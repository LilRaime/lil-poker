package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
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
