package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"lil-poker/internal/config"
	"lil-poker/internal/game"
	"lil-poker/internal/middleware"
	"lil-poker/internal/store"
)

func TestClientIP(t *testing.T) {
	req1 := httptest.NewRequest(http.MethodGet, "/", nil)
	req1.RemoteAddr = "203.0.113.10:54321"
	if got := clientIP(req1); got != "203.0.113.10" {
		t.Errorf("expected 203.0.113.10, got %s", got)
	}

	req2 := httptest.NewRequest(http.MethodGet, "/", nil)
	req2.Header.Set("X-Real-IP", "198.51.100.5")
	req2.RemoteAddr = "10.0.0.1:1234"
	if got := clientIP(req2); got != "198.51.100.5" {
		t.Errorf("expected 198.51.100.5, got %s", got)
	}

	req3 := httptest.NewRequest(http.MethodGet, "/", nil)
	req3.Header.Set("X-Forwarded-For", "192.0.2.7, 10.0.0.1")
	req3.RemoteAddr = "10.0.0.1:1234"
	if got := clientIP(req3); got != "192.0.2.7" {
		t.Errorf("expected 192.0.2.7, got %s", got)
	}
}

func TestIsOriginAllowed(t *testing.T) {
	s := &Server{allowedOrigins: nil}

	same := httptest.NewRequest(http.MethodPost, "http://example.com:8090/api/rooms", nil)
	if !s.isOriginAllowed(same, "http://example.com:8090") {
		t.Error("expected same-origin to be allowed when ALLOWED_ORIGINS is empty")
	}

	cross := httptest.NewRequest(http.MethodPost, "http://example.com:8090/api/rooms", nil)
	if s.isOriginAllowed(cross, "https://evil.example") {
		t.Error("expected cross-origin to be denied when ALLOWED_ORIGINS is empty")
	}

	s.allowedOrigins = []string{"https://app.example"}
	if !s.isOriginAllowed(cross, "https://app.example") {
		t.Error("expected configured origin to be allowed")
	}
}

func TestRateLimiterIgnoresForgedCookieAndPort(t *testing.T) {
	s := &Server{
		cookieSecret: []byte("test-secret"),
		authLimiter:  middleware.NewLimiter(0.01, 2),
	}
	defer s.authLimiter.Close()

	h := s.limit(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}, s.authLimiter)

	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
		req.RemoteAddr = "203.0.113.5:" + string(rune('1'+i)) + "000"
		req.AddCookie(&http.Cookie{Name: "poker_session", Value: "forged-" + string(rune('a'+i))})
		w := httptest.NewRecorder()
		h(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("request %d: expected 200, got %d", i+1, w.Code)
		}
	}

	req3 := httptest.NewRequest(http.MethodPost, "/api/auth/login", nil)
	req3.RemoteAddr = "203.0.113.5:9999"
	req3.AddCookie(&http.Cookie{Name: "poker_session", Value: "forged-c"})
	w3 := httptest.NewRecorder()
	h(w3, req3)
	if w3.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on 3rd request from same IP with forged cookie, got %d", w3.Code)
	}
}

func requireTestRedis(t *testing.T, s *Server) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	if err := s.rdb.Ping(ctx).Err(); err != nil {
		t.Skipf("Skipping test: Redis is not running: %v", err)
	}
}

func TestHandleCreateAndBlindsRejectNonCreator(t *testing.T) {
	s := NewServer(nil, config.Config{CookieSecret: "test-secret"})
	defer s.Close()
	requireTestRedis(t, s)

	creator := &store.User{UUID: "creator-1", Username: "Creator", Chips: 10000}
	other := &store.User{UUID: "other-2", Username: "Other", Chips: 10000}
	s.cacheSet(creator.UUID, creator)
	s.cacheSet(other.UUID, other)

	r := s.rm.CreateRoom("ROOM01", "Creator Room", creator.UUID, 6, 10, 20, 5, 10000, 3, 20, "")

	handler := s.Handler()
	otherCookie := &http.Cookie{Name: "poker_session", Value: s.signCookieValue(other.UUID)}

	createBody, _ := json.Marshal(CreateGameRequest{SmallBlind: 50, BigBlind: 100})
	reqCreate := httptest.NewRequest(http.MethodPost, "/api/game/create?room="+r.ID, bytes.NewBuffer(createBody))
	reqCreate.AddCookie(otherCookie)
	wCreate := httptest.NewRecorder()
	handler.ServeHTTP(wCreate, reqCreate)
	if wCreate.Code != http.StatusForbidden {
		t.Errorf("expected 403 for non-creator reset, got %d: %s", wCreate.Code, wCreate.Body.String())
	}

	blindsBody, _ := json.Marshal(UpdateBlindsRequest{SmallBlind: 50, BigBlind: 100})
	reqBlinds := httptest.NewRequest(http.MethodPost, "/api/game/blinds?room="+r.ID, bytes.NewBuffer(blindsBody))
	reqBlinds.AddCookie(otherCookie)
	wBlinds := httptest.NewRecorder()
	handler.ServeHTTP(wBlinds, reqBlinds)
	if wBlinds.Code != http.StatusForbidden {
		t.Errorf("expected 403 for non-creator blinds update, got %d: %s", wBlinds.Code, wBlinds.Body.String())
	}
}

func TestHandleRebuyRejectedDuringActiveHand(t *testing.T) {
	s := NewServer(nil, config.Config{CookieSecret: "test-secret"})
	defer s.Close()
	requireTestRedis(t, s)

	user := &store.User{UUID: "p1-uuid", Username: "Alice", Chips: 0}
	s.cacheSet(user.UUID, user)

	r := s.rm.CreateRoom("ROOM02", "Active Room", user.UUID, 6, 10, 20, 5, 10000, 3, 20, "")
	r.Sg.Lock()
	g := r.Sg.GetGame()
	_ = g.AddPlayer(user.UUID, user.Username, 1000, 0)
	_ = g.AddPlayer("p2-uuid", "Bob", 1000, 1)
	if err := g.Start(); err != nil {
		r.Sg.Unlock()
		t.Fatalf("start game: %v", err)
	}
	g.Players[0].Chips = 0
	g.Players[0].AllIn = true
	g.Phase = game.PhaseFlop
	r.Sg.Unlock()

	body, _ := json.Marshal(RebuyRequest{UUID: user.UUID})
	req := httptest.NewRequest(http.MethodPost, "/api/auth/rebuy?room="+r.ID, bytes.NewBuffer(body))
	req.AddCookie(&http.Cookie{Name: "poker_session", Value: s.signCookieValue(user.UUID)})
	w := httptest.NewRecorder()
	s.Handler().ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for mid-hand rebuy, got %d: %s", w.Code, w.Body.String())
	}
}
