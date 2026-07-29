package api

import (
	"bytes"
	"context"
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
	"time"

	"lil-poker/internal/store"
)

type AddBotRequest struct {
	Type string `json:"type"`
}

func (s *Server) handleAddBot(w http.ResponseWriter, r *http.Request) {
	r2 := s.roomFromRequest(w, r)
	if r2 == nil {
		return
	}

	s.RequireAuth(func(w http.ResponseWriter, r *http.Request, user *store.User) {
		if user != nil && r2.CreatorID != "" && user.UUID != r2.CreatorID {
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

		dockerSocketPath := "/var/run/docker.sock"

		if _, err := os.Stat(dockerSocketPath); err == nil {
			hostname, hostErr := os.Hostname()
			if hostErr != nil {
				slog.Error("Failed to get hostname for Docker API lookup", "err", hostErr)
				writeError(w, http.StatusInternalServerError, "failed to get backend hostname")
				return
			}

			dialer := func(ctx context.Context, _, _ string) (net.Conn, error) {
				return net.Dial("unix", dockerSocketPath)
			}
			client := &http.Client{
				Transport: &http.Transport{
					DialContext: dialer,
				},
			}

			resp, getErr := client.Get(fmt.Sprintf("http://localhost/containers/%s/json", hostname))
			if getErr != nil {
				slog.Error("Docker API lookup failed", "err", getErr)
				writeError(w, http.StatusInternalServerError, "failed to contact Docker daemon")
				return
			}
			defer resp.Body.Close()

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
				botName = fmt.Sprintf("PPO_Bot_%d", time.Now().Unix()%1000)
				containerCmd = []string{
					"python", "-m", "agent.play_live",
					"--room", r2.ID,
					"--url", backendURL,
					"--name", botName,
					"--device", "cpu",
				}
			} else {
				imageName = "lil-poker-mccfr"
				botName = fmt.Sprintf("CFR_Bot_%d", time.Now().Unix()%1000)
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
				Image      string         `json:"Image"`
				Cmd        []string       `json:"Cmd"`
				HostConfig HostConfigType `json:"HostConfig"`
			}

			createPayload := CreateContainerReq{
				Image: imageName,
				Cmd:   containerCmd,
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

			createURL := fmt.Sprintf("http://localhost/containers/create?name=%s", url.QueryEscape(botName))
			postResp, createErr := client.Post(createURL, "application/json", bytes.NewReader(payloadBytes))
			if createErr != nil {
				slog.Error("Failed to post container create to Docker socket", "err", createErr)
				writeError(w, http.StatusInternalServerError, "failed to request container creation")
				return
			}
			defer postResp.Body.Close()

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

			startUrl := fmt.Sprintf("http://localhost/containers/%s/start", createResp.ID)
			startResp, startErr := client.Post(startUrl, "application/json", nil)
			if startErr != nil {
				slog.Error("Failed to start container via Docker API", "err", startErr)
				writeError(w, http.StatusInternalServerError, "failed to start bot container")
				return
			}
			defer startResp.Body.Close()

			if startResp.StatusCode != http.StatusNoContent && startResp.StatusCode != http.StatusOK {
				slog.Error("Docker container start returned status", "status", startResp.Status)
				writeError(w, http.StatusInternalServerError, "Docker failed to start container")
				return
			}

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
			botName = fmt.Sprintf("PPO_Bot_%d", time.Now().Unix()%1000)
			pythonPath := "/mnt/e/lil-poker-rl/.venv/bin/python"
			botDir := "/mnt/e/lil-poker-rl"

			if _, err := os.Stat(pythonPath); os.IsNotExist(err) {
				cwd, _ := os.Getwd()
				relPath := filepath.Join(cwd, "..", "lil-poker-rl")
				if _, err := os.Stat(filepath.Join(relPath, ".venv", "bin", "python")); err == nil {
					pythonPath = filepath.Join(relPath, ".venv", "bin", "python")
					botDir = relPath
				} else {
					pythonPath = "python3"
					botDir = "."
				}
			}

			execCmd = exec.Command(pythonPath, "-m", "agent.play_live", "--room", r2.ID, "--url", backendURL, "--name", botName, "--device", "cpu")
			execCmd.Dir = botDir
		} else {
			botName = fmt.Sprintf("CFR_Bot_%d", time.Now().Unix()%1000)
			cwd, _ := os.Getwd()
			rustDir := filepath.Join(cwd, "..", "lil-poker-rs")

			if _, err := os.Stat(rustDir); err == nil {
				execCmd = exec.Command("cargo", "run", "--release", "--bin", "play_live", "--", "--room", r2.ID, "--url", backendURL, "--name", botName, "--subgame-search")
				execCmd.Dir = rustDir
			} else {
				execCmd = exec.Command("play_live", "--room", r2.ID, "--url", backendURL, "--name", botName, "--subgame-search")
			}
		}

		execCmd.Stdout = os.Stdout
		execCmd.Stderr = os.Stderr

		startErr := execCmd.Start()
		if startErr != nil {
			slog.Error("Failed to start local bot process", "err", startErr)
			writeError(w, http.StatusInternalServerError, "failed to start bot locally")
			return
		}

		go func() {
			waitErr := execCmd.Wait()
			if waitErr != nil {
				slog.Info("Local bot process exited", "name", botName, "err", waitErr)
			} else {
				slog.Info("Local bot process exited cleanly", "name", botName)
			}
		}()

		slog.Info("Successfully spawned local bot process", "name", botName)
		writeJSON(w, http.StatusCreated, map[string]string{
			"message": fmt.Sprintf("Spawned local bot process '%s'", botName),
		})
	})(w, r)
}
