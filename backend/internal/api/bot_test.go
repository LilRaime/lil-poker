package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"lil-poker/internal/game"
	"lil-poker/internal/room"
)

func TestGenerateBotName(t *testing.T) {
	for _, prefix := range []string{"CFR_Bot_", "PPO_Bot_"} {
		name := generateBotName(prefix)
		if !strings.HasPrefix(name, prefix) {
			t.Errorf("expected name %q to have prefix %q", name, prefix)
		}
		if len(name) > 12 {
			t.Errorf("expected name %q length <= 12 (guest max), got %d", name, len(name))
		}
	}
}

func TestBotTracker_StopByNameRoomAndAll(t *testing.T) {
	var mu sync.Mutex
	var stopped []string

	bt := &botTracker{
		stopDocker: func(_ context.Context, containerID string) error {
			mu.Lock()
			stopped = append(stopped, containerID)
			mu.Unlock()
			return nil
		},
	}

	bt.Register(&managedBot{Name: "CFR_Bot_a1b2", RoomID: "ROOM1", ContainerID: "c1"})
	bt.Register(&managedBot{Name: "PPO_Bot_c3d4", RoomID: "ROOM1", ContainerID: "c2"})
	bt.Register(&managedBot{Name: "CFR_Bot_e5f6", RoomID: "ROOM2", ContainerID: "c3"})

	bt.StopByName(context.Background(), "ROOM1", "CFR_Bot_a1b2")
	bt.StopByName(context.Background(), "ROOM1", "CFR_Bot_a1b2")

	mu.Lock()
	if len(stopped) != 1 || stopped[0] != "c1" {
		t.Fatalf("expected only c1 stopped, got %v", stopped)
	}
	stopped = nil
	mu.Unlock()

	bt.StopByName(context.Background(), "ROOM1", "PPO_Bot_c3d4_9988")
	mu.Lock()
	if len(stopped) != 1 || stopped[0] != "c2" {
		t.Fatalf("expected c2 stopped on suffixed guest name, got %v", stopped)
	}
	stopped = nil
	mu.Unlock()

	bt.Register(&managedBot{Name: "CFR_Bot_1111", RoomID: "ROOM1", ContainerID: "c4"})
	bt.Register(&managedBot{Name: "CFR_Bot_2222", RoomID: "ROOM2", ContainerID: "c5"})

	bt.StopByRoom(context.Background(), "ROOM1")
	mu.Lock()
	if len(stopped) != 1 || stopped[0] != "c4" {
		t.Fatalf("expected only c4 stopped for ROOM1, got %v", stopped)
	}
	stopped = nil
	mu.Unlock()

	bt.StopAll(context.Background())
	mu.Lock()
	if len(stopped) != 2 {
		t.Fatalf("expected 2 remaining bots (c3, c5) stopped on StopAll, got %v", stopped)
	}
	mu.Unlock()

	if rem := bt.TakeAll(); len(rem) != 0 {
		t.Errorf("expected 0 remaining bots after StopAll, got %d", len(rem))
	}
}

func TestStopDockerContainerWithClient(t *testing.T) {
	t.Run("stop succeeds with 204", func(t *testing.T) {
		var calls []string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			calls = append(calls, r.Method+" "+r.URL.String())
			w.WriteHeader(http.StatusNoContent)
		}))
		defer srv.Close()

		err := stopDockerContainerWithClient(context.Background(), srv.Client(), srv.URL, "cid123")
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(calls) != 1 || calls[0] != "POST /containers/cid123/stop?t=2" {
			t.Errorf("unexpected Docker API calls: %v", calls)
		}
	})

	t.Run("stop returns 500 and falls back to force delete", func(t *testing.T) {
		var calls []string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			calls = append(calls, r.Method+" "+r.URL.String())
			if r.Method == http.MethodPost {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			w.WriteHeader(http.StatusNoContent)
		}))
		defer srv.Close()

		err := stopDockerContainerWithClient(context.Background(), srv.Client(), srv.URL, "cid456")
		if err != nil {
			t.Fatalf("unexpected error on fallback delete: %v", err)
		}
		if len(calls) != 2 ||
			calls[0] != "POST /containers/cid456/stop?t=2" ||
			calls[1] != "DELETE /containers/cid456?force=true" {
			t.Errorf("unexpected Docker API calls: %v", calls)
		}
	})
}

func TestSelectNextHostNeverPicksBot(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	bt := &botTracker{}
	s := &Server{rm: rm, bots: bt}
	r := rm.CreateRoom("BOTHOST", "Bot Host Test", "creator", 6, 10, 20, 5, 10000, 3, 20, "")

	bt.Register(&managedBot{Name: "ManagedBotX", RoomID: r.ID, ContainerID: "c1"})
	r.AllowBotName("CustomBotY")

	r.Wsm.Register(room.NewWsClient(nil, "bot-managed", "ManagedBotX_42"))
	r.Wsm.Register(room.NewWsClient(nil, "bot-custom", "CustomBotY_7"))
	r.Wsm.Register(room.NewWsClient(nil, "bot-cfr", "CFR_Bot_9999"))
	r.Wsm.Register(room.NewWsClient(nil, "bot-ppo", "PPO_Bot_1234"))

	r.Sg.Lock()
	_ = r.Sg.GetGame().AddPlayer("bot-managed", "ManagedBotX_42", 10000, 0)
	_ = r.Sg.GetGame().AddPlayer("bot-cfr", "CFR_Bot_9999", 10000, 1)
	r.Sg.Unlock()

	if id, name := s.selectNextHost(r, "creator"); id != "" || name != "" {
		t.Fatalf("expected no bot to be selected as host, got %q (%q)", id, name)
	}

	r.Wsm.Register(room.NewWsClient(nil, "human-obs", "Alice"))
	if id, name := s.selectNextHost(r, "creator"); id != "human-obs" || name != "Alice" {
		t.Fatalf("expected observer human Alice, got %q (%q)", id, name)
	}

	r.Wsm.Register(room.NewWsClient(nil, "human-seat", "Bob"))
	r.Sg.Lock()
	_ = r.Sg.GetGame().AddPlayer("human-seat", "Bob", 10000, 2)
	r.Sg.Unlock()

	if id, name := s.selectNextHost(r, "creator"); id != "human-seat" || name != "Bob" {
		t.Fatalf("expected seated human Bob, got %q (%q)", id, name)
	}
}

func TestHandleTransferHostRejectsBotsAndTransfersToHuman(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	bt := &botTracker{}
	s := &Server{rm: rm, bots: bt, bypassAuth: true}
	r := rm.CreateRoom("XFER01", "Transfer Room", "creator", 6, 10, 20, 5, 10000, 3, 20, "")

	r.Wsm.Register(room.NewWsClient(nil, "bot-1", "CFR_Bot_1234"))
	r.Wsm.Register(room.NewWsClient(nil, "human-2", "Alice"))

	botBody, _ := json.Marshal(TransferHostRequest{TargetUUID: "bot-1"})
	reqBot := httptest.NewRequest(http.MethodPost, "/api/game/transfer-host?room="+r.ID, bytes.NewBuffer(botBody))
	wBot := httptest.NewRecorder()
	s.handleTransferHost(wBot, reqBot)
	if wBot.Code != http.StatusBadRequest || !strings.Contains(wBot.Body.String(), "bot") {
		t.Fatalf("expected 400 rejecting bot host transfer, got %d %s", wBot.Code, wBot.Body.String())
	}

	offBody, _ := json.Marshal(TransferHostRequest{TargetUUID: "offline-user"})
	reqOff := httptest.NewRequest(http.MethodPost, "/api/game/transfer-host?room="+r.ID, bytes.NewBuffer(offBody))
	wOff := httptest.NewRecorder()
	s.handleTransferHost(wOff, reqOff)
	if wOff.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for offline target, got %d %s", wOff.Code, wOff.Body.String())
	}

	okBody, _ := json.Marshal(TransferHostRequest{TargetUUID: "human-2"})
	reqOK := httptest.NewRequest(http.MethodPost, "/api/game/transfer-host?room="+r.ID, bytes.NewBuffer(okBody))
	wOK := httptest.NewRecorder()
	s.handleTransferHost(wOK, reqOK)
	if wOK.Code != http.StatusOK {
		t.Fatalf("expected 200 transferring host to human-2, got %d %s", wOK.Code, wOK.Body.String())
	}
	if r.GetCreatorID() != "human-2" {
		t.Fatalf("expected creator_id=human-2, got %s", r.GetCreatorID())
	}
}

func TestAutoVoteBotsForRITDeclines(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	s := &Server{rm: rm, bots: &botTracker{}}

	r1 := rm.CreateRoom("RITBOT", "RIT Bot Room", "human-1", 6, 10, 20, 5, 1000, 3, 20, "")
	r1.ConfigureExtras(0, "none", true)
	r1.Sg.Lock()
	g1 := r1.Sg.GetGame()
	_ = g1.AddPlayer("human-1", "Alice", 300, 0)
	_ = g1.AddPlayer("bot-1", "CFR_Bot_1111", 300, 1)
	if err := g1.Start(); err != nil {
		r1.Sg.Unlock()
		t.Fatalf("g1 Start failed: %v", err)
	}
	_ = g1.Act(g1.ActivePlayerID, game.ActionAllIn, 0)
	_ = g1.Act(g1.ActivePlayerID, game.ActionAllIn, 0)
	pendingBefore := g1.RunItTwicePending
	r1.Sg.Unlock()
	if !pendingBefore {
		t.Fatal("expected g1 RunItTwicePending=true before autoVoteBotsForRIT")
	}

	s.autoVoteBotsForRIT(r1)

	r1.Sg.RLock()
	pendingAfter := g1.RunItTwicePending
	activeAfter := g1.RunItTwiceActive
	secondLen := len(g1.SecondBoard)
	phaseAfter := g1.Phase
	r1.Sg.RUnlock()

	if pendingAfter || activeAfter || secondLen != 0 || phaseAfter != game.PhaseWaiting {
		t.Fatalf("expected bot to decline RIT and run single board, got pending=%v active=%v secondLen=%d phase=%s",
			pendingAfter, activeAfter, secondLen, phaseAfter)
	}

	r2 := rm.CreateRoom("RITHUM", "RIT Human Room", "human-1", 6, 10, 20, 5, 1000, 3, 20, "")
	r2.ConfigureExtras(0, "none", true)
	r2.Sg.Lock()
	g2 := r2.Sg.GetGame()
	_ = g2.AddPlayer("human-1", "Alice", 300, 0)
	_ = g2.AddPlayer("human-2", "Bob", 300, 1)
	if err := g2.Start(); err != nil {
		r2.Sg.Unlock()
		t.Fatalf("g2 Start failed: %v", err)
	}
	_ = g2.Act(g2.ActivePlayerID, game.ActionAllIn, 0)
	_ = g2.Act(g2.ActivePlayerID, game.ActionAllIn, 0)
	r2.Sg.Unlock()

	s.autoVoteBotsForRIT(r2)

	r2.Sg.RLock()
	humanPending := g2.RunItTwicePending
	r2.Sg.RUnlock()
	if !humanPending {
		t.Fatal("expected human-only RIT vote to remain pending")
	}
}
