package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"lil-poker/internal/store"
)

type AddBotRequest struct {
	Type string `json:"type"`
}

type managedBot struct {
	Name        string
	RoomID      string
	ContainerID string
	Cmd         *exec.Cmd
}

type botTracker struct {
	mu         sync.Mutex
	bots       []*managedBot
	stopDocker func(ctx context.Context, containerID string) error
	stopLocal  func(cmd *exec.Cmd) error
}

func resolveDockerAPIURL() string {
	return strings.TrimRight(strings.TrimSpace(os.Getenv("DOCKER_API_URL")), "/")
}

func resolveDockerSocketPath() string {
	if sock := strings.TrimSpace(os.Getenv("DOCKER_SOCK")); sock != "" {
		return sock
	}
	return "/var/run/docker.sock"
}

func newBotTracker(apiURL, socketPath string) *botTracker {
	return &botTracker{
		stopDocker: func(ctx context.Context, containerID string) error {
			return stopDockerContainer(ctx, apiURL, socketPath, containerID)
		},
		stopLocal: stopLocalProcess,
	}
}

func (bt *botTracker) Register(b *managedBot) {
	if bt == nil || b == nil {
		return
	}
	bt.mu.Lock()
	bt.bots = append(bt.bots, b)
	bt.mu.Unlock()
}

func (bt *botTracker) UnregisterCmd(cmd *exec.Cmd) {
	if bt == nil || cmd == nil {
		return
	}
	bt.mu.Lock()
	defer bt.mu.Unlock()
	kept := bt.bots[:0]
	for _, b := range bt.bots {
		if b.Cmd != cmd {
			kept = append(kept, b)
		}
	}
	bt.bots = kept
}

func (bt *botTracker) IsManagedBot(roomID, playerName string) bool {
	if bt == nil || playerName == "" {
		return false
	}
	bt.mu.Lock()
	defer bt.mu.Unlock()
	for _, b := range bt.bots {
		if (roomID == "" || b.RoomID == roomID) && matchesBotName(b.Name, playerName) {
			return true
		}
	}
	return false
}

func matchesBotName(botName, playerName string) bool {
	if botName == "" || playerName == "" {
		return false
	}
	b := strings.ToLower(botName)
	p := strings.ToLower(playerName)
	return p == b || strings.HasPrefix(p, b+"_")
}

func (bt *botTracker) TakeByName(roomID, playerName string) []*managedBot {
	if bt == nil || playerName == "" {
		return nil
	}
	bt.mu.Lock()
	defer bt.mu.Unlock()
	var taken []*managedBot
	kept := bt.bots[:0]
	for _, b := range bt.bots {
		if (roomID == "" || b.RoomID == roomID) && matchesBotName(b.Name, playerName) {
			taken = append(taken, b)
		} else {
			kept = append(kept, b)
		}
	}
	bt.bots = kept
	return taken
}

func (bt *botTracker) TakeByRoom(roomID string) []*managedBot {
	if bt == nil || roomID == "" {
		return nil
	}
	bt.mu.Lock()
	defer bt.mu.Unlock()
	var taken []*managedBot
	kept := bt.bots[:0]
	for _, b := range bt.bots {
		if b.RoomID == roomID {
			taken = append(taken, b)
		} else {
			kept = append(kept, b)
		}
	}
	bt.bots = kept
	return taken
}

func (bt *botTracker) TakeAll() []*managedBot {
	if bt == nil {
		return nil
	}
	bt.mu.Lock()
	defer bt.mu.Unlock()
	taken := bt.bots
	bt.bots = nil
	return taken
}

func (bt *botTracker) StopBots(ctx context.Context, list []*managedBot) {
	if bt == nil || len(list) == 0 {
		return
	}
	var wg sync.WaitGroup
	for _, b := range list {
		wg.Add(1)
		go func(bot *managedBot) {
			defer wg.Done()
			if bot.ContainerID != "" && bt.stopDocker != nil {
				if err := bt.stopDocker(ctx, bot.ContainerID); err != nil {
					slog.Warn("failed to stop bot container", "name", bot.Name, "container_id", bot.ContainerID, "err", err)
				} else {
					slog.Info("stopped bot container", "name", bot.Name, "container_id", bot.ContainerID)
				}
			}
			if bot.Cmd != nil && bt.stopLocal != nil {
				if err := bt.stopLocal(bot.Cmd); err != nil {
					slog.Warn("failed to stop local bot process", "name", bot.Name, "err", err)
				} else {
					slog.Info("stopped local bot process", "name", bot.Name)
				}
			}
		}(b)
	}
	wg.Wait()
}

func (bt *botTracker) StopByName(ctx context.Context, roomID, playerName string) {
	bt.StopBots(ctx, bt.TakeByName(roomID, playerName))
}

func (bt *botTracker) StopByRoom(ctx context.Context, roomID string) {
	bt.StopBots(ctx, bt.TakeByRoom(roomID))
}

func (bt *botTracker) StopAll(ctx context.Context) {
	bt.StopBots(ctx, bt.TakeAll())
}

func stopLocalProcess(cmd *exec.Cmd) error {
	if cmd == nil || cmd.Process == nil {
		return nil
	}
	if err := syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL); err != nil {
		if killErr := cmd.Process.Kill(); killErr != nil && killErr != os.ErrProcessDone {
			return killErr
		}
	}
	return nil
}

func newDockerClient(socketPath string, timeout time.Duration) *http.Client {
	dialer := func(ctx context.Context, _, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, "unix", socketPath)
	}
	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			DialContext: dialer,
		},
	}
}

func newDockerTransportClient(apiURL, socketPath string, timeout time.Duration) (*http.Client, string) {
	if apiURL != "" {
		return &http.Client{Timeout: timeout}, strings.TrimRight(apiURL, "/")
	}
	return newDockerClient(socketPath, timeout), "http://localhost"
}

func stopDockerContainer(ctx context.Context, apiURL, socketPath, containerID string) error {
	if containerID == "" {
		return nil
	}
	client, baseURL := newDockerTransportClient(apiURL, socketPath, 5*time.Second)
	return stopDockerContainerWithClient(ctx, client, baseURL, containerID)
}

func stopDockerContainerWithClient(ctx context.Context, client *http.Client, baseURL, containerID string) error {
	if containerID == "" {
		return nil
	}
	baseURL = strings.TrimRight(baseURL, "/")
	escapedID := url.PathEscape(containerID)

	stopURL := fmt.Sprintf("%s/containers/%s/stop?t=2", baseURL, escapedID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, stopURL, nil)
	if err != nil {
		return fmt.Errorf("create docker stop request: %w", err)
	}
	resp, err := client.Do(req)
	if err == nil {
		_ = resp.Body.Close()
		if resp.StatusCode == http.StatusNoContent ||
			resp.StatusCode == http.StatusNotModified ||
			resp.StatusCode == http.StatusNotFound {
			return nil
		}
	}

	delURL := fmt.Sprintf("%s/containers/%s?force=true", baseURL, escapedID)
	delReq, delErr := http.NewRequestWithContext(ctx, http.MethodDelete, delURL, nil)
	if delErr != nil {
		return fmt.Errorf("create docker remove request: %w", delErr)
	}
	delResp, delDoErr := client.Do(delReq)
	if delDoErr != nil {
		return fmt.Errorf("docker force remove container %s: %w", containerID, delDoErr)
	}
	defer func() { _ = delResp.Body.Close() }()

	if delResp.StatusCode == http.StatusNoContent ||
		delResp.StatusCode == http.StatusOK ||
		delResp.StatusCode == http.StatusNotFound {
		return nil
	}
	return fmt.Errorf("docker force remove container %s returned status %s", containerID, delResp.Status)
}

func generateBotName(prefix string) string {
	b := make([]byte, 2)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%s%04x", prefix, time.Now().UnixNano()&0xffff)
	}
	return prefix + hex.EncodeToString(b)
}

func (s *Server) stopBotByNameAsync(roomID, playerName string) {
	if s.bots == nil || playerName == "" {
		return
	}
	matched := s.bots.TakeByName(roomID, playerName)
	if len(matched) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		s.bots.StopBots(ctx, matched)
	}()
}

func (s *Server) stopBotsForRoom(roomID string) {
	if s.bots == nil || roomID == "" {
		return
	}
	matched := s.bots.TakeByRoom(roomID)
	if len(matched) == 0 {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		s.bots.StopBots(ctx, matched)
	}()
}

func (s *Server) stopAllBots() {
	if s.bots == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	s.bots.StopAll(ctx)
}

func (s *Server) handleAddBot(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		creatorID := r2.GetCreatorID()
		if user != nil && creatorID != "" && user.UUID != creatorID {
			writeError(w, http.StatusForbidden, "only the room creator can add bots")
			return
		}

		r2.Sg.Lock()
		playersCount := len(r2.Sg.GetGame().Players)
		maxPlayers := r2.MaxPlayers
		r2.Sg.Unlock()

		if playersCount >= maxPlayers {
			writeError(w, http.StatusBadRequest, "room is full")
			return
		}

		botType := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("type")))
		if botType == "" && r.Body != nil {
			var req AddBotRequest
			_ = json.NewDecoder(r.Body).Decode(&req)
			botType = strings.ToLower(strings.TrimSpace(req.Type))
		}
		if botType == "" {
			botType = "mccfr"
		}

		var imageName string
		var botName string
		var containerCmd []string

		dockerAPIURL := resolveDockerAPIURL()
		dockerSocketPath := resolveDockerSocketPath()
		useDocker := dockerAPIURL != ""
		if !useDocker {
			if _, err := os.Stat(dockerSocketPath); err == nil {
				useDocker = true
			}
		}

		if useDocker {
			hostname, hostErr := os.Hostname()
			if hostErr != nil {
				slog.Error("Failed to get hostname for Docker API lookup", "err", hostErr)
				writeError(w, http.StatusInternalServerError, "failed to get backend hostname")
				return
			}

			client, baseURL := newDockerTransportClient(dockerAPIURL, dockerSocketPath, 10*time.Second)

			resp, getErr := client.Get(fmt.Sprintf("%s/containers/%s/json", baseURL, hostname))
			if getErr != nil {
				slog.Error("Docker API lookup failed", "err", getErr)
				writeError(w, http.StatusInternalServerError, "failed to contact Docker daemon")
				return
			}
			defer func() { _ = resp.Body.Close() }()

			if resp.StatusCode != http.StatusOK {
				slog.Error("Docker API inspect returned non-200 status", "status", resp.Status)
				writeError(w, http.StatusInternalServerError, "failed to inspect self container")
				return
			}

			var inspectData struct {
				NetworkSettings struct {
					Networks map[string]interface{} `json:"Networks"`
				} `json:"NetworkSettings"`
			}
			if decodeErr := json.NewDecoder(resp.Body).Decode(&inspectData); decodeErr != nil {
				slog.Error("Failed to decode Docker API response", "err", decodeErr)
				writeError(w, http.StatusInternalServerError, "failed to parse container inspection")
				return
			}

			networkName := "lil-poker_default"
			for netName := range inspectData.NetworkSettings.Networks {
				networkName = netName
				break
			}

			port := os.Getenv("PORT")
			if port == "" {
				port = "8080"
			}
			backendURL := fmt.Sprintf("http://%s:%s", hostname, port)

			if botType == "ppo" || botType == "rl" {
				imageName = "lil-poker-rl"
				botName = generateBotName("PPO_Bot_")
				r2.AllowBotName(botName)
				containerCmd = []string{
					"python", "-m", "agent.play_live",
					"--room", r2.ID,
					"--url", backendURL,
					"--name", botName,
					"--device", "cpu",
				}
			} else {
				imageName = "lil-poker-mccfr"
				botName = generateBotName("CFR_Bot_")
				r2.AllowBotName(botName)
				containerCmd = []string{
					"--room", r2.ID,
					"--url", backendURL,
					"--name", botName,
					"--strategy", "models/holdem_abstract_strategy.json",
					"--subgame-search",
				}
			}

			type HostConfigType struct {
				NetworkMode string `json:"NetworkMode"`
				AutoRemove  bool   `json:"AutoRemove"`
			}
			type CreateContainerReq struct {
				Image      string            `json:"Image"`
				Cmd        []string          `json:"Cmd"`
				Labels     map[string]string `json:"Labels"`
				HostConfig HostConfigType    `json:"HostConfig"`
			}

			createPayload := CreateContainerReq{
				Image: imageName,
				Cmd:   containerCmd,
				Labels: map[string]string{
					"lil-poker.managed-bot": "true",
					"lil-poker.room-id":     r2.ID,
					"lil-poker.bot-name":    botName,
					"lil-poker.server-id":   s.serverID,
				},
				HostConfig: HostConfigType{
					NetworkMode: networkName,
					AutoRemove:  true,
				},
			}

			payloadBytes, marshalErr := json.Marshal(createPayload)
			if marshalErr != nil {
				slog.Error("Failed to marshal docker create request", "err", marshalErr)
				writeError(w, http.StatusInternalServerError, "failed to serialize container payload")
				return
			}

			createURL := fmt.Sprintf("%s/containers/create?name=%s", baseURL, url.QueryEscape(botName))
			postResp, createErr := client.Post(createURL, "application/json", bytes.NewReader(payloadBytes))
			if createErr != nil {
				slog.Error("Failed to post container create to Docker socket", "err", createErr)
				writeError(w, http.StatusInternalServerError, "failed to request container creation")
				return
			}
			defer func() { _ = postResp.Body.Close() }()

			if postResp.StatusCode == http.StatusNotFound {
				slog.Error(fmt.Sprintf("Docker image '%s' not found", imageName))
				writeError(w, http.StatusBadRequest, fmt.Sprintf("Docker image '%s' not found. Please build it first: `docker build -t %s .`", imageName, imageName))
				return
			}

			if postResp.StatusCode != http.StatusCreated && postResp.StatusCode != http.StatusOK {
				slog.Error("Docker container create returned status", "status", postResp.Status)
				writeError(w, http.StatusInternalServerError, "Docker failed to create container")
				return
			}

			var createResp struct {
				ID string `json:"Id"`
			}
			if decodeErr := json.NewDecoder(postResp.Body).Decode(&createResp); decodeErr != nil {
				slog.Error("Failed to decode Docker container create response", "err", decodeErr)
				writeError(w, http.StatusInternalServerError, "failed to parse container creation response")
				return
			}

			startUrl := fmt.Sprintf("%s/containers/%s/start", baseURL, createResp.ID)
			startResp, startErr := client.Post(startUrl, "application/json", nil)
			if startErr != nil {
				slog.Error("Failed to start container via Docker API", "err", startErr)
				_ = stopDockerContainer(context.Background(), dockerAPIURL, dockerSocketPath, createResp.ID)
				writeError(w, http.StatusInternalServerError, "failed to start bot container")
				return
			}
			defer func() { _ = startResp.Body.Close() }()

			if startResp.StatusCode != http.StatusNoContent && startResp.StatusCode != http.StatusOK {
				slog.Error("Docker container start returned status", "status", startResp.Status)
				_ = stopDockerContainer(context.Background(), dockerAPIURL, dockerSocketPath, createResp.ID)
				writeError(w, http.StatusInternalServerError, "Docker failed to start container")
				return
			}

			s.bots.Register(&managedBot{
				Name:        botName,
				RoomID:      r2.ID,
				ContainerID: createResp.ID,
			})
			r2.Touch()

			slog.Info("Successfully spawned bot inside Docker container", "name", botName, "image", imageName, "id", createResp.ID)
			writeJSON(w, http.StatusCreated, map[string]string{
				"message": fmt.Sprintf("Spawned bot '%s' inside Docker container (%s)", botName, imageName),
			})
			return
		}

		port := os.Getenv("PORT")
		if port == "" {
			port = "8080"
		}
		backendURL := fmt.Sprintf("http://localhost:%s", port)

		var execCmd *exec.Cmd

		if botType == "ppo" || botType == "rl" {
			botName = generateBotName("PPO_Bot_")
			r2.AllowBotName(botName)
			botDir := strings.TrimSpace(os.Getenv("RL_BOT_DIR"))
			pythonPath := strings.TrimSpace(os.Getenv("RL_BOT_PYTHON"))

			if botDir == "" {
				cwd, _ := os.Getwd()
				relPath := filepath.Join(cwd, "..", "lil-poker-rl")
				if _, err := os.Stat(relPath); err == nil {
					botDir = relPath
				} else {
					botDir = "."
				}
			}
			if pythonPath == "" {
				venvPython := filepath.Join(botDir, ".venv", "bin", "python")
				if _, err := os.Stat(venvPython); err == nil {
					pythonPath = venvPython
				} else {
					pythonPath = "python3"
				}
			}

			execCmd = exec.Command(pythonPath, "-m", "agent.play_live", "--room", r2.ID, "--url", backendURL, "--name", botName, "--device", "cpu")
			execCmd.Dir = botDir
		} else {
			botName = generateBotName("CFR_Bot_")
			r2.AllowBotName(botName)
			rustDir := strings.TrimSpace(os.Getenv("MCCFR_BOT_DIR"))
			if rustDir == "" {
				cwd, _ := os.Getwd()
				candidate := filepath.Join(cwd, "..", "lil-poker-rs")
				if _, err := os.Stat(candidate); err == nil {
					rustDir = candidate
				}
			}

			if rustDir != "" {
				execCmd = exec.Command("cargo", "run", "--release", "--bin", "play_live", "--", "--room", r2.ID, "--url", backendURL, "--name", botName, "--subgame-search")
				execCmd.Dir = rustDir
			} else {
				execCmd = exec.Command("play_live", "--room", r2.ID, "--url", backendURL, "--name", botName, "--subgame-search")
			}
		}

		execCmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
		execCmd.Stdout = os.Stdout
		execCmd.Stderr = os.Stderr

		startErr := execCmd.Start()
		if startErr != nil {
			slog.Error("Failed to start local bot process", "err", startErr)
			writeError(w, http.StatusInternalServerError, "failed to start bot locally")
			return
		}

		s.bots.Register(&managedBot{
			Name:   botName,
			RoomID: r2.ID,
			Cmd:    execCmd,
		})
		r2.Touch()

		go func(cmd *exec.Cmd, name string) {
			waitErr := cmd.Wait()
			s.bots.UnregisterCmd(cmd)
			if waitErr != nil {
				slog.Info("Local bot process exited", "name", name, "err", waitErr)
			} else {
				slog.Info("Local bot process exited cleanly", "name", name)
			}
		}(execCmd, botName)

		slog.Info("Successfully spawned local bot process", "name", botName)
		writeJSON(w, http.StatusCreated, map[string]string{
			"message": fmt.Sprintf("Spawned local bot process '%s'", botName),
		})
	})(w, r)
}
