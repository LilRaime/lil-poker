package tests

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"lil-poker/internal/api"
	"lil-poker/internal/card"
	"lil-poker/internal/deck"
	"lil-poker/internal/game"
	"lil-poker/internal/room"
	"lil-poker/internal/store"
	"lil-poker/internal/types"
)

func TestRoomCreatorTransferAndAutoDealSnapshot(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	r := rm.CreateRoom("HOST01", "Host Room", "creator-1", 6, 25, 50, 5, 10000, 3, 30, "")
	if r.GetCreatorID() != "creator-1" {
		t.Fatalf("expected creator-1, got %s", r.GetCreatorID())
	}

	r.SetCreator("player-2")
	if r.GetCreatorID() != "player-2" {
		t.Fatalf("expected creator to transfer to player-2, got %s", r.GetCreatorID())
	}
	if r.Info().CreatorID != "player-2" {
		t.Fatalf("expected Info().CreatorID=player-2, got %s", r.Info().CreatorID)
	}

	r.Sg.SetAutoDeal(true)
	r.Sg.SetAutoDealDeadline(123456789)
	snap := r.Sg.GetStatus("player-2", 0, 10000)
	if !snap.AutoDeal {
		t.Error("expected AutoDeal=true in snapshot")
	}
	if snap.AutoDealDeadline != 123456789 {
		t.Errorf("expected AutoDealDeadline=123456789, got %d", snap.AutoDealDeadline)
	}
	if snap.MaxPlayers != 6 {
		t.Errorf("expected MaxPlayers=6, got %d", snap.MaxPlayers)
	}

	if clients := r.Wsm.ConnectedClients(); len(clients) != 0 {
		t.Errorf("expected 0 connected clients, got %d", len(clients))
	}
}

func TestCompletedHandCapturesHoleCards(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p1", "Alice", 1000, 0)
	_ = g.AddPlayer("p2", "Bob", 1000, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
		t.Fatalf("Fold failed: %v", err)
	}
	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected CompletedHand")
	}
	for _, rec := range completed.Players {
		if len(rec.HoleCards) != 2 {
			t.Errorf("player %s: expected 2 recorded hole cards, got %v", rec.PlayerID, rec.HoleCards)
		}
	}
}

func TestHandReplayPrivacyAndExport(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	registerUser := func(username, password string) (*http.Cookie, string) {
		body, _ := json.Marshal(map[string]string{"username": username, "password": password})
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBuffer(body))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("register %s failed: %d %s", username, w.Code, w.Body.String())
		}
		var out struct {
			UUID string `json:"uuid"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		var session *http.Cookie
		for _, c := range w.Result().Cookies() {
			if c.Name == "poker_session" {
				session = c
			}
		}
		if session == nil {
			t.Fatalf("missing session cookie for %s", username)
		}
		return session, out.UUID
	}

	c1, u1 := registerUser("replay_alice", "pass1234")
	c2, u2 := registerUser("replay_bob", "pass1234")
	c3, u3 := registerUser("replay_carol", "pass1234")

	r := srv.RoomManager().CreateRoom("REPLAY1", "Replay Room", u1, 6, 10, 20, 5, 1000, 3, 20, "")
	_ = r.Sg.GetGame().AddPlayer(u1, "replay_alice", 1000, 0)
	_ = r.Sg.GetGame().AddPlayer(u2, "replay_bob", 1000, 1)
	_ = r.Sg.GetGame().AddPlayer(u3, "replay_carol", 1000, 2)

	r.Sg.Lock()
	g := r.Sg.GetGame()
	if err := g.Start(); err != nil {
		r.Sg.Unlock()
		t.Fatalf("Start failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
		r.Sg.Unlock()
		t.Fatalf("fold failed: %v", err)
	}
	foldedID := ""
	for _, p := range g.Players {
		if p.Folded {
			foldedID = p.ID
			break
		}
	}
	for g.Phase != game.PhaseWaiting {
		action := game.ActionCheck
		if g.Players[g.ActiveIdx].Bet < g.CurrentBet {
			action = game.ActionCall
		}
		if err := g.Act(g.ActivePlayerID, action, 0); err != nil {
			r.Sg.Unlock()
			t.Fatalf("act failed: %v", err)
		}
	}
	completed := g.ConsumeCompletedHand()
	r.Sg.Unlock()

	if err := store.RecordCompletedHand(db, r.ID, "cash", completed); err != nil {
		t.Fatalf("RecordCompletedHand failed: %v", err)
	}

	var handID int64
	if err := db.QueryRow(`SELECT id FROM hand_records WHERE room_id = $1 LIMIT 1`, r.ID).Scan(&handID); err != nil {
		t.Fatalf("lookup hand id: %v", err)
	}

	viewerCookie := c1
	viewerID := u1
	if foldedID == u1 {
		viewerCookie = c2
		viewerID = u2
	}
	_ = c3

	reqReplay := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/dashboard/hands/%d", handID), nil)
	reqReplay.AddCookie(viewerCookie)
	wReplay := httptest.NewRecorder()
	handler.ServeHTTP(wReplay, reqReplay)
	if wReplay.Code != http.StatusOK {
		t.Fatalf("hand replay failed: %d %s", wReplay.Code, wReplay.Body.String())
	}

	var replay types.HandReplayResponse
	if err := json.Unmarshal(wReplay.Body.Bytes(), &replay); err != nil {
		t.Fatalf("decode replay: %v", err)
	}
	for _, p := range replay.Players {
		if p.UserID == viewerID || p.WentToShowdown {
			if len(p.HoleCards) != 2 {
				t.Errorf("expected hole cards for %s", p.UserID)
			}
		} else if p.UserID == foldedID {
			if len(p.HoleCards) != 0 {
				t.Errorf("folded opponent %s hole cards leaked: %v", p.UserID, p.HoleCards)
			}
		}
	}

	reqCSV := httptest.NewRequest(http.MethodGet, "/api/dashboard/export?format=csv", nil)
	reqCSV.AddCookie(viewerCookie)
	wCSV := httptest.NewRecorder()
	handler.ServeHTTP(wCSV, reqCSV)
	if wCSV.Code != http.StatusOK || !strings.Contains(wCSV.Body.String(), "hand_id,played_at") {
		t.Fatalf("csv export unexpected: %d %s", wCSV.Code, wCSV.Body.String())
	}

	reqTXT := httptest.NewRequest(http.MethodGet, "/api/dashboard/export?format=txt", nil)
	reqTXT.AddCookie(viewerCookie)
	wTXT := httptest.NewRecorder()
	handler.ServeHTTP(wTXT, reqTXT)
	if wTXT.Code != http.StatusOK || !strings.Contains(wTXT.Body.String(), "Lil-Poker Hand #") {
		t.Fatalf("txt export unexpected: %d %s", wTXT.Code, wTXT.Body.String())
	}
}

func TestGuestUpgradeAndLeaderboard(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	guestBody, _ := json.Marshal(map[string]string{"username": "tempguest"})
	reqGuest := httptest.NewRequest(http.MethodPost, "/api/auth/guest", bytes.NewBuffer(guestBody))
	wGuest := httptest.NewRecorder()
	handler.ServeHTTP(wGuest, reqGuest)
	if wGuest.Code != http.StatusCreated {
		t.Fatalf("guest auth failed: %d %s", wGuest.Code, wGuest.Body.String())
	}
	var session *http.Cookie
	for _, c := range wGuest.Result().Cookies() {
		if c.Name == "poker_session" {
			session = c
		}
	}

	upBody, _ := json.Marshal(api.UpgradeGuestRequest{Username: "permuser", Password: "newpassword"})
	reqUp := httptest.NewRequest(http.MethodPost, "/api/auth/guest/upgrade", bytes.NewBuffer(upBody))
	reqUp.AddCookie(session)
	wUp := httptest.NewRecorder()
	handler.ServeHTTP(wUp, reqUp)
	if wUp.Code != http.StatusOK {
		t.Fatalf("guest upgrade failed: %d %s", wUp.Code, wUp.Body.String())
	}

	reqMe := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	reqMe.AddCookie(session)
	wMe := httptest.NewRecorder()
	handler.ServeHTTP(wMe, reqMe)
	if wMe.Code != http.StatusOK {
		t.Fatalf("me failed: %d %s", wMe.Code, wMe.Body.String())
	}
	var me struct {
		Username string `json:"username"`
		IsGuest  bool   `json:"is_guest"`
	}
	_ = json.Unmarshal(wMe.Body.Bytes(), &me)
	if me.Username != "permuser" || me.IsGuest {
		t.Fatalf("expected permuser with is_guest=false, got %+v", me)
	}

	reqLB := httptest.NewRequest(http.MethodGet, "/api/leaderboard?sort=chips", nil)
	reqLB.AddCookie(session)
	wLB := httptest.NewRecorder()
	handler.ServeHTTP(wLB, reqLB)
	if wLB.Code != http.StatusOK {
		t.Fatalf("leaderboard failed: %d %s", wLB.Code, wLB.Body.String())
	}
	var lb types.LeaderboardResponse
	if err := json.Unmarshal(wLB.Body.Bytes(), &lb); err != nil {
		t.Fatalf("decode leaderboard: %v", err)
	}
	if len(lb.Entries) == 0 || lb.Entries[0].Username != "permuser" {
		t.Fatalf("expected permuser on chips leaderboard, got %+v", lb.Entries)
	}
}

func TestRoomPasswordUpdateAutoDealAndClose(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	register := func(name string) (*http.Cookie, string) {
		body, _ := json.Marshal(map[string]string{"username": name, "password": "password123"})
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBuffer(body))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		var out struct {
			UUID string `json:"uuid"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		for _, c := range w.Result().Cookies() {
			if c.Name == "poker_session" {
				return c, out.UUID
			}
		}
		t.Fatalf("no session cookie for %s", name)
		return nil, ""
	}

	creatorCookie, creatorID := register("ctrl_host")
	otherCookie, _ := register("ctrl_other")

	r := srv.RoomManager().CreateRoom("CTRL01", "Control Room", creatorID, 6, 10, 20, 5, 1000, 3, 20, "")

	pwBody, _ := json.Marshal(api.UpdateRoomPasswordRequest{Password: "secret99"})
	reqPwDenied := httptest.NewRequest(http.MethodPost, "/api/game/password?room="+r.ID, bytes.NewBuffer(pwBody))
	reqPwDenied.AddCookie(otherCookie)
	wPwDenied := httptest.NewRecorder()
	handler.ServeHTTP(wPwDenied, reqPwDenied)
	if wPwDenied.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-creator password update, got %d", wPwDenied.Code)
	}

	reqPwOK := httptest.NewRequest(http.MethodPost, "/api/game/password?room="+r.ID, bytes.NewBuffer(pwBody))
	reqPwOK.AddCookie(creatorCookie)
	wPwOK := httptest.NewRecorder()
	handler.ServeHTTP(wPwOK, reqPwOK)
	if wPwOK.Code != http.StatusOK || !r.HasPassword() {
		t.Fatalf("expected password set, got %d has_password=%v", wPwOK.Code, r.HasPassword())
	}

	adBody, _ := json.Marshal(api.AutoDealRequest{Enabled: true})
	reqAdDenied := httptest.NewRequest(http.MethodPost, "/api/game/auto-deal?room="+r.ID, bytes.NewBuffer(adBody))
	reqAdDenied.AddCookie(otherCookie)
	wAdDenied := httptest.NewRecorder()
	handler.ServeHTTP(wAdDenied, reqAdDenied)
	if wAdDenied.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-creator auto-deal, got %d", wAdDenied.Code)
	}

	reqAdOK := httptest.NewRequest(http.MethodPost, "/api/game/auto-deal?room="+r.ID, bytes.NewBuffer(adBody))
	reqAdOK.AddCookie(creatorCookie)
	wAdOK := httptest.NewRecorder()
	handler.ServeHTTP(wAdOK, reqAdOK)
	if wAdOK.Code != http.StatusOK || !r.Sg.GetAutoDeal() {
		t.Fatalf("expected auto-deal enabled, got %d enabled=%v", wAdOK.Code, r.Sg.GetAutoDeal())
	}

	reqCloseDenied := httptest.NewRequest(http.MethodPost, "/api/game/close?room="+r.ID, nil)
	reqCloseDenied.AddCookie(otherCookie)
	wCloseDenied := httptest.NewRecorder()
	handler.ServeHTTP(wCloseDenied, reqCloseDenied)
	if wCloseDenied.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-creator close room, got %d", wCloseDenied.Code)
	}

	reqCloseOK := httptest.NewRequest(http.MethodPost, "/api/game/close?room="+r.ID, nil)
	reqCloseOK.AddCookie(creatorCookie)
	wCloseOK := httptest.NewRecorder()
	handler.ServeHTTP(wCloseOK, reqCloseOK)
	if wCloseOK.Code != http.StatusOK {
		t.Fatalf("expected 200 on close room, got %d", wCloseOK.Code)
	}
	if _, exists := srv.RoomManager().GetRoom(r.ID); exists {
		t.Fatal("expected room to be deleted after close")
	}
}

func TestRabbitHuntDealsRemainingBoardAfterFoldOut(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p1", "Alice", 1000, 0)
	_ = g.AddPlayer("p2", "Bob", 1000, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCall, 0); err != nil {
		t.Fatalf("call failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
		t.Fatalf("check failed: %v", err)
	}
	if g.Phase != game.PhaseFlop || len(g.Board) != 3 {
		t.Fatalf("expected Flop with 3 cards, got phase=%s len=%d", g.Phase, len(g.Board))
	}

	if err := g.Act(g.ActivePlayerID, game.ActionRaise, 40); err != nil {
		t.Fatalf("flop bet failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
		t.Fatalf("flop fold failed: %v", err)
	}
	if !g.CanRabbitHunt {
		t.Fatal("expected CanRabbitHunt=true after flop fold-out")
	}

	cards1, err := g.RabbitHunt()
	if err != nil {
		t.Fatalf("RabbitHunt failed: %v", err)
	}
	if len(cards1) != 2 {
		t.Fatalf("expected 2 rabbit cards, got %d", len(cards1))
	}
	if len(g.Board) != 3 {
		t.Fatalf("real board must stay at 3 cards, got %d", len(g.Board))
	}

	cards2, err := g.RabbitHunt()
	if err != nil {
		t.Fatalf("second RabbitHunt should be idempotent: %v", err)
	}
	if len(cards2) != 2 || cards1[0] != cards2[0] || cards1[1] != cards2[1] {
		t.Fatalf("expected identical rabbit cards on second call, got %v vs %v", cards1, cards2)
	}

	g2 := game.NewGame(10, 20)
	_ = g2.AddPlayer("p1", "Alice", 1000, 0)
	_ = g2.AddPlayer("p2", "Bob", 1000, 1)
	if err := g2.Start(); err != nil {
		t.Fatalf("g2 Start failed: %v", err)
	}
	for g2.Phase != game.PhaseWaiting {
		action := game.ActionCheck
		if g2.Players[g2.ActiveIdx].Bet < g2.CurrentBet {
			action = game.ActionCall
		}
		if err := g2.Act(g2.ActivePlayerID, action, 0); err != nil {
			t.Fatalf("g2 act failed: %v", err)
		}
	}
	if g2.CanRabbitHunt {
		t.Fatal("expected CanRabbitHunt=false after full showdown")
	}
	if _, err := g2.RabbitHunt(); err == nil {
		t.Fatal("expected error when rabbit hunting after full showdown")
	}
	_ = deck.New()
	_ = card.New(card.Ace, card.Spades)
}

func TestTournamentFinishStandingsAndRematch(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	r := rm.CreateRoom("SNG01", "SnG Room", "p1", 6, 50, 100, 5, 1000, 3, 20, "")
	r.Sg.Lock()
	g := r.Sg.GetGame()
	_ = g.AddPlayer("p1", "Alice", 1000, 0)
	_ = g.AddPlayer("p2", "Bob", 1000, 1)
	_ = g.AddPlayer("p3", "Carol", 1000, 2)

	g.HandCount = 4
	g.Phase = game.PhaseWaiting
	g.Players[0].Chips = 3000
	g.Players[0].HandsPlayed = 4
	g.Players[0].HandsVPIP = 2
	g.Players[0].BiggestPotWon = 1500
	g.Players[1].Chips = 0
	g.Players[1].HandsPlayed = 4
	g.Players[2].Chips = 0
	g.Players[2].HandsPlayed = 2
	g.EliminatedOrder = []string{"p3", "p2"}
	r.Sg.Unlock()

	snap := r.Sg.GetStatus("p1", 0, 1000)
	if snap.TournamentResult == nil || !snap.TournamentResult.Finished {
		t.Fatal("expected TournamentResult.Finished=true")
	}
	st := snap.TournamentResult.Standings
	if len(st) != 3 {
		t.Fatalf("expected 3 standings, got %d", len(st))
	}
	if st[0].PlayerID != "p1" || st[0].Rank != 1 || !st[0].IsWinner {
		t.Fatalf("expected p1 as 1st place winner, got %+v", st[0])
	}
	if st[1].PlayerID != "p2" || st[1].Rank != 2 {
		t.Fatalf("expected p2 as 2nd place, got %+v", st[1])
	}
	if st[2].PlayerID != "p3" || st[2].Rank != 3 {
		t.Fatalf("expected p3 as 3rd place, got %+v", st[2])
	}

	r.Sg.Lock()
	g.SmallBlind = 200
	g.BigBlind = 400
	g.Rematch(r.InitialSmallBlind, r.InitialBigBlind, r.StartingChips, r.MaxRebuys)
	r.Sg.Unlock()

	after := r.Sg.GetStatus("p1", 0, 1000)
	if after.TournamentResult != nil {
		t.Fatalf("expected TournamentResult cleared after rematch, got %+v", after.TournamentResult)
	}
	if after.SmallBlind != 50 || after.BigBlind != 100 {
		t.Fatalf("expected initial blinds restored 50/100, got %d/%d", after.SmallBlind, after.BigBlind)
	}
	for _, p := range after.Players {
		if p.Chips != 1000 || p.SittingOut || p.HandsPlayed != 0 || p.HandsVPIP != 0 || p.BiggestPotWon != 0 {
			t.Fatalf("expected player %s fully reset on rematch, got %+v", p.ID, p)
		}
	}
}

func TestAddPlayerRespectsMaxPlayersSeats(t *testing.T) {
	g := game.NewGame(10, 20)
	g.MaxPlayers = 2

	if err := g.AddPlayer("p1", "Alice", 1000, 2); err == nil {
		t.Fatal("expected seat 2 to be rejected on a 2-seat table")
	}
	if err := g.AddPlayer("p1", "Alice", 1000, -1); err != nil {
		t.Fatalf("add p1: %v", err)
	}
	if err := g.AddPlayer("p2", "Bob", 1000, -1); err != nil {
		t.Fatalf("add p2: %v", err)
	}
	if g.Players[0].Seat != 0 || g.Players[1].Seat != 1 {
		t.Fatalf("expected seats 0 and 1, got %d and %d", g.Players[0].Seat, g.Players[1].Seat)
	}
	if err := g.AddPlayer("p3", "Carol", 1000, -1); err == nil {
		t.Fatal("expected 3rd player to be rejected on a 2-seat table")
	}
}

func TestClassicAnteAndBigBlindAnteDeadPot(t *testing.T) {
	g := game.NewGame(10, 20)
	g.AnteMode = "classic"
	g.Ante = 5
	_ = g.AddPlayer("p1", "Alice", 100, 0)
	_ = g.AddPlayer("p2", "Bob", 100, 1)
	_ = g.AddPlayer("p3", "Carol", 100, 2)

	if err := g.Start(); err != nil {
		t.Fatalf("classic ante Start failed: %v", err)
	}
	if g.CurrentBet != 20 {
		t.Fatalf("expected CurrentBet=20 unaffected by classic ante, got %d", g.CurrentBet)
	}
	if g.DeadPot != 15 {
		t.Fatalf("expected DeadPot=15, got %d", g.DeadPot)
	}
	if g.Pot != 45 {
		t.Fatalf("expected Pot=45 (15 ante + 10 sb + 20 bb), got %d", g.Pot)
	}

	g2 := game.NewGame(10, 20)
	g2.AnteMode = "bba"
	g2.Ante = 20
	_ = g2.AddPlayer("p1", "Alice", 200, 0)
	_ = g2.AddPlayer("p2", "Bob", 200, 1)
	if err := g2.Start(); err != nil {
		t.Fatalf("bba Start failed: %v", err)
	}
	if g2.DeadPot != 20 {
		t.Fatalf("expected BBA DeadPot=20, got %d", g2.DeadPot)
	}
	if g2.CurrentBet != 20 {
		t.Fatalf("expected CurrentBet=20 unaffected by BBA, got %d", g2.CurrentBet)
	}
	if g2.Pot != 50 {
		t.Fatalf("expected Pot=50 (10 sb + 20 bb + 20 bba), got %d", g2.Pot)
	}

	g3 := game.NewGame(50, 100)
	g3.AnteMode = "bba"
	g3.Ante = 100
	_ = g3.AddPlayer("short", "Short", 100, 0)
	_ = g3.AddPlayer("deep", "Deep", 1000, 1)
	if err := g3.Start(); err != nil {
		t.Fatalf("g3 Start failed: %v", err)
	}
	g3.Players[0].Hole = []card.Card{card.New(card.Ace, card.Spades), card.New(card.Ace, card.Hearts)}
	g3.Players[1].Hole = []card.Card{card.New(card.Two, card.Clubs), card.New(card.Three, card.Diamonds)}
	g3.Deck = deck.New()
	if g3.Phase != game.PhaseWaiting {
		if err := g3.Act(g3.ActivePlayerID, game.ActionAllIn, 0); err != nil {
			t.Fatalf("g3 all-in failed: %v", err)
		}
	}
	if g3.Phase != game.PhaseWaiting {
		action := game.ActionCheck
		if g3.Players[g3.ActiveIdx].Bet < g3.CurrentBet {
			action = game.ActionCall
		}
		if err := g3.Act(g3.ActivePlayerID, action, 0); err != nil {
			t.Fatalf("g3 second act failed: %v", err)
		}
	}
	totalChips := g3.Players[0].Chips + g3.Players[1].Chips
	if totalChips != 1100 {
		t.Fatalf("expected chip conservation 1100, got %d", totalChips)
	}
	if g3.Players[0].Chips == 0 && g3.Players[1].Chips != 1100 {
		t.Fatalf("unexpected chips distribution: %d / %d", g3.Players[0].Chips, g3.Players[1].Chips)
	}
	if g3.DeadPot != 0 || g3.Pot != 0 {
		t.Fatalf("expected pot and dead pot cleared after showdown, got pot=%d dead=%d", g3.Pot, g3.DeadPot)
	}
}

func TestRunItTwiceVoteDualBoardSplitAndZeroSum(t *testing.T) {
	g := game.NewGame(10, 20)
	g.RunItTwiceEnabled = true
	_ = g.AddPlayer("p1", "Alice", 500, 0)
	_ = g.AddPlayer("p2", "Bob", 500, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCall, 0); err != nil {
		t.Fatalf("preflop call failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
		t.Fatalf("preflop check failed: %v", err)
	}
	if g.Phase != game.PhaseFlop || len(g.Board) != 3 {
		t.Fatalf("expected flop with 3 cards, got %s len=%d", g.Phase, len(g.Board))
	}
	flopPrefix := append([]card.Card(nil), g.Board...)

	if err := g.Act(g.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("all-in 1 failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("all-in 2 failed: %v", err)
	}
	if !g.RunItTwicePending {
		t.Fatal("expected RunItTwicePending=true after flop all-in")
	}
	if err := g.Act("p1", game.ActionCheck, 0); err == nil {
		t.Fatal("expected actions rejected while RIT vote pending")
	}

	resolved, err := g.VoteRunItTwice("p1", true)
	if err != nil || resolved {
		t.Fatalf("expected first agree vote unresolved, got resolved=%v err=%v", resolved, err)
	}
	resolved, err = g.VoteRunItTwice("p2", true)
	if err != nil || !resolved {
		t.Fatalf("expected second agree vote to resolve, got resolved=%v err=%v", resolved, err)
	}

	if !g.RunItTwiceActive || g.Phase != game.PhaseWaiting {
		t.Fatalf("expected RunItTwiceActive and Waiting, got active=%v phase=%s", g.RunItTwiceActive, g.Phase)
	}
	if len(g.Board) != 5 || len(g.SecondBoard) != 5 {
		t.Fatalf("expected two 5-card boards, got %d and %d", len(g.Board), len(g.SecondBoard))
	}
	for i := 0; i < 3; i++ {
		if g.Board[i] != flopPrefix[i] || g.SecondBoard[i] != flopPrefix[i] {
			t.Fatalf("expected both boards to share flop prefix at %d", i)
		}
	}
	seen := make(map[card.Card]bool)
	for _, c := range append(append([]card.Card(nil), g.Board[3:]...), g.SecondBoard[3:]...) {
		if seen[c] {
			t.Fatalf("duplicate runout card across boards: %v", c)
		}
		seen[c] = true
	}
	if g.Players[0].Chips+g.Players[1].Chips != 1000 {
		t.Fatalf("expected zero-sum 1000 total chips, got %d", g.Players[0].Chips+g.Players[1].Chips)
	}
	hasB1, hasB2 := false, false
	for _, w := range g.LastWinners {
		if w.Board == 1 {
			hasB1 = true
		}
		if w.Board == 2 {
			hasB2 = true
		}
	}
	if !hasB1 || !hasB2 {
		t.Fatalf("expected winners tagged for Board 1 and Board 2, got %+v", g.LastWinners)
	}

	g2 := game.NewGame(10, 20)
	g2.RunItTwiceEnabled = true
	_ = g2.AddPlayer("p1", "Alice", 300, 0)
	_ = g2.AddPlayer("p2", "Bob", 300, 1)
	if err := g2.Start(); err != nil {
		t.Fatalf("g2 Start failed: %v", err)
	}
	if err := g2.Act(g2.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("g2 all-in 1 failed: %v", err)
	}
	if err := g2.Act(g2.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("g2 all-in 2 failed: %v", err)
	}
	if !g2.RunItTwicePending {
		t.Fatal("expected g2 RunItTwicePending=true")
	}
	resolved, err = g2.VoteRunItTwice("p1", false)
	if err != nil || !resolved {
		t.Fatalf("expected decline vote to resolve immediately, got resolved=%v err=%v", resolved, err)
	}
	if g2.RunItTwiceActive || len(g2.SecondBoard) != 0 || len(g2.Board) != 5 {
		t.Fatalf("expected single 5-card board after decline, got active=%v b1=%d b2=%d", g2.RunItTwiceActive, len(g2.Board), len(g2.SecondBoard))
	}
	if g2.Players[0].Chips+g2.Players[1].Chips != 600 {
		t.Fatalf("expected zero-sum 600 total chips, got %d", g2.Players[0].Chips+g2.Players[1].Chips)
	}
}

func TestStartingHandsMatrixEquityAndOpponentFilter(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	register := func(name string) (*http.Cookie, string) {
		body, _ := json.Marshal(map[string]string{"username": name, "password": "password123"})
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBuffer(body))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("register %s failed: %d %s", name, w.Code, w.Body.String())
		}
		var out struct {
			UUID string `json:"uuid"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		for _, c := range w.Result().Cookies() {
			if c.Name == "poker_session" {
				return c, out.UUID
			}
		}
		t.Fatalf("missing session cookie for %s", name)
		return nil, ""
	}

	heroCookie, heroID := register("matrix_hero")
	_, humanOppID := register("matrix_human")
	_, botOppID := register("CFR_Bot_9999")

	handVsHuman := &game.CompletedHand{
		HandNum:      1,
		SmallBlind:   10,
		BigBlind:     20,
		PotTotal:     200,
		Board:        []string{"2♣", "7♦", "9♣", "4♠", "J♦"},
		ReachedPhase: "showdown",
		Players: []game.HandPlayerRecord{
			{
				PlayerID:       heroID,
				Position:       "BTN",
				HoleCards:      []string{"A♠", "A♥"},
				InvestedChips:  100,
				WonChips:       200,
				NetChips:       100,
				NetBB:          5,
				WonHand:        true,
				VPIP:           true,
				PFR:            true,
				SawFlop:        true,
				WentToShowdown: true,
				WonAtShowdown:  true,
				HandRank:       "Pair of Aces",
			},
			{
				PlayerID:       humanOppID,
				Position:       "BB",
				HoleCards:      []string{"K♠", "K♥"},
				InvestedChips:  100,
				WonChips:       0,
				NetChips:       -100,
				NetBB:          -5,
				VPIP:           true,
				SawFlop:        true,
				WentToShowdown: true,
				HandRank:       "Pair of Kings",
			},
		},
	}

	handVsBot := &game.CompletedHand{
		HandNum:      2,
		SmallBlind:   10,
		BigBlind:     20,
		PotTotal:     120,
		Board:        []string{"3♥", "8♦", "Q♠", "2♦", "K♣"},
		ReachedPhase: "river",
		Players: []game.HandPlayerRecord{
			{
				PlayerID:       heroID,
				Position:       "SB",
				HoleCards:      []string{"A♦", "K♦"},
				InvestedChips:  60,
				WonChips:       0,
				NetChips:       -60,
				NetBB:          -3,
				VPIP:           true,
				SawFlop:        true,
				WentToShowdown: true,
				HandRank:       "Pair of Kings",
			},
			{
				PlayerID:       botOppID,
				Position:       "BB",
				HoleCards:      []string{"Q♥", "Q♣"},
				InvestedChips:  60,
				WonChips:       120,
				NetChips:       60,
				NetBB:          3,
				WonHand:        true,
				VPIP:           true,
				SawFlop:        true,
				WentToShowdown: true,
				WonAtShowdown:  true,
				HandRank:       "Three of a Kind, Queens",
			},
		},
		Actions: []game.RecordedAction{
			{
				PlayerID:     heroID,
				Seq:          1,
				Phase:        "preflop",
				Action:       "call",
				Amount:       60,
				ToCall:       60,
				FacingBet:    true,
				IsAggressive: false,
				PotBefore:    60,
			},
		},
	}

	if err := store.RecordCompletedHand(db, "MATR01", "cash", handVsHuman); err != nil {
		t.Fatalf("record handVsHuman: %v", err)
	}
	if err := store.RecordCompletedHand(db, "MATR01", "cash", handVsBot); err != nil {
		t.Fatalf("record handVsBot: %v", err)
	}

	var humanHandCode, botHandCode string
	var humanVsBot, botVsBot, actionVsBot bool
	if err := db.QueryRow(
		`SELECT phs.starting_hand, phs.vs_bot
		 FROM player_hand_stats phs
		 JOIN hand_records hr ON hr.id = phs.hand_id
		 WHERE hr.room_id = 'MATR01' AND hr.hand_num = 1 AND phs.user_id = $1`,
		heroID,
	).Scan(&humanHandCode, &humanVsBot); err != nil {
		t.Fatalf("query hand 1 optimized columns: %v", err)
	}
	if humanHandCode != "AA" || humanVsBot {
		t.Fatalf("expected starting_hand=AA vs_bot=false, got %q %v", humanHandCode, humanVsBot)
	}
	if err := db.QueryRow(
		`SELECT phs.starting_hand, phs.vs_bot
		 FROM player_hand_stats phs
		 JOIN hand_records hr ON hr.id = phs.hand_id
		 WHERE hr.room_id = 'MATR01' AND hr.hand_num = 2 AND phs.user_id = $1`,
		heroID,
	).Scan(&botHandCode, &botVsBot); err != nil {
		t.Fatalf("query hand 2 optimized columns: %v", err)
	}
	if botHandCode != "AKs" || !botVsBot {
		t.Fatalf("expected starting_hand=AKs vs_bot=true, got %q %v", botHandCode, botVsBot)
	}
	if err := db.QueryRow(
		`SELECT pas.vs_bot
		 FROM player_action_stats pas
		 JOIN hand_records hr ON hr.id = pas.hand_id
		 WHERE hr.room_id = 'MATR01' AND hr.hand_num = 2 AND pas.user_id = $1
		 LIMIT 1`,
		heroID,
	).Scan(&actionVsBot); err != nil {
		t.Fatalf("query action vs_bot: %v", err)
	}
	if !actionVsBot {
		t.Fatal("expected player_action_stats.vs_bot=true for hand vs bot")
	}

	getDash := func(opponent string) types.DashboardResponse {
		req := httptest.NewRequest(http.MethodGet, "/api/dashboard?opponent="+opponent, nil)
		req.AddCookie(heroCookie)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("dashboard(%s) failed: %d %s", opponent, w.Code, w.Body.String())
		}
		var resp types.DashboardResponse
		if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode dashboard(%s): %v", opponent, err)
		}
		return resp
	}

	allDash := getDash("all")
	if allDash.Summary.HandsPlayed != 2 || len(allDash.StartingHands) != 2 {
		t.Fatalf("expected 2 hands and 2 starting hand cells, got hands=%d matrix=%+v", allDash.Summary.HandsPlayed, allDash.StartingHands)
	}
	if allDash.Filters.Opponent != "all" {
		t.Fatalf("expected opponent=all, got %q", allDash.Filters.Opponent)
	}

	humansDash := getDash("humans")
	if humansDash.Summary.HandsPlayed != 1 || humansDash.Summary.NetChips != 100 {
		t.Fatalf("expected 1 hand (+100) vs humans, got %+v", humansDash.Summary)
	}
	if len(humansDash.StartingHands) != 1 || humansDash.StartingHands[0].Hand != "AA" {
		t.Fatalf("expected AA cell vs humans, got %+v", humansDash.StartingHands)
	}

	botsDash := getDash("bots")
	if botsDash.Summary.HandsPlayed != 1 || botsDash.Summary.NetChips != -60 {
		t.Fatalf("expected 1 hand (-60) vs bots, got %+v", botsDash.Summary)
	}
	if len(botsDash.StartingHands) != 1 || botsDash.StartingHands[0].Hand != "AKs" {
		t.Fatalf("expected AKs cell vs bots, got %+v", botsDash.StartingHands)
	}

	reqBad := httptest.NewRequest(http.MethodGet, "/api/dashboard?opponent=aliens", nil)
	reqBad.AddCookie(heroCookie)
	wBad := httptest.NewRecorder()
	handler.ServeHTTP(wBad, reqBad)
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for invalid opponent filter, got %d", wBad.Code)
	}

	var handID int64
	if err := db.QueryRow(`SELECT id FROM hand_records WHERE room_id = 'MATR01' AND hand_num = 1 LIMIT 1`).Scan(&handID); err != nil {
		t.Fatalf("lookup hand 1: %v", err)
	}
	reqReplay := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/dashboard/hands/%d", handID), nil)
	reqReplay.AddCookie(heroCookie)
	wReplay := httptest.NewRecorder()
	handler.ServeHTTP(wReplay, reqReplay)
	if wReplay.Code != http.StatusOK {
		t.Fatalf("hand replay failed: %d %s", wReplay.Code, wReplay.Body.String())
	}
	var replay types.HandReplayResponse
	if err := json.Unmarshal(wReplay.Body.Bytes(), &replay); err != nil {
		t.Fatalf("decode replay: %v", err)
	}
	if replay.Equities["river"][heroID].EquityPct != 100.0 {
		t.Fatalf("expected hero river equity 100.0, got %+v", replay.Equities)
	}
	if replay.Equities["preflop"][heroID].EquityPct <= 70 {
		t.Fatalf("expected hero AA preflop equity >70, got %+v", replay.Equities["preflop"])
	}

	reqLB := httptest.NewRequest(http.MethodGet, "/api/leaderboard?opponent=humans&sort=net_chips", nil)
	reqLB.AddCookie(heroCookie)
	wLB := httptest.NewRecorder()
	handler.ServeHTTP(wLB, reqLB)
	if wLB.Code != http.StatusOK {
		t.Fatalf("leaderboard failed: %d %s", wLB.Code, wLB.Body.String())
	}
	var lb types.LeaderboardResponse
	if err := json.Unmarshal(wLB.Body.Bytes(), &lb); err != nil {
		t.Fatalf("decode leaderboard: %v", err)
	}
	if lb.Opponent != "humans" || len(lb.Entries) == 0 || lb.Entries[0].UUID != heroID || lb.Entries[0].NetChips != 100 {
		t.Fatalf("unexpected humans leaderboard: %+v", lb)
	}
}

func TestAllInEVCalculationAndProfitCurve(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	register := func(name string) (*http.Cookie, string) {
		body, _ := json.Marshal(map[string]string{"username": name, "password": "password123"})
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBuffer(body))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != http.StatusCreated {
			t.Fatalf("register %s failed: %d %s", name, w.Code, w.Body.String())
		}
		var out struct {
			UUID string `json:"uuid"`
		}
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		for _, c := range w.Result().Cookies() {
			if c.Name == "poker_session" {
				return c, out.UUID
			}
		}
		t.Fatalf("missing session cookie for %s", name)
		return nil, ""
	}

	heroCookie, heroID := register("ev_hero")
	_, oppID := register("ev_villain")

	g := game.NewGame(10, 20)
	_ = g.AddPlayer(heroID, "ev_hero", 200, 0)
	_ = g.AddPlayer(oppID, "ev_villain", 200, 1)
	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	g.Players[0].Hole = []card.Card{card.New(card.Ace, card.Spades), card.New(card.Ace, card.Hearts)}
	g.Players[1].Hole = []card.Card{card.New(card.Two, card.Clubs), card.New(card.Three, card.Diamonds)}
	g.Deck = deck.New()
	if err := g.Act(g.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("all-in 1 failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionAllIn, 0); err != nil {
		t.Fatalf("all-in 2 failed: %v", err)
	}
	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected CompletedHand")
	}
	var heroRec *game.HandPlayerRecord
	for i := range completed.Players {
		if completed.Players[i].PlayerID == heroID {
			heroRec = &completed.Players[i]
		}
	}
	if heroRec == nil || !heroRec.HasAllInEV {
		t.Fatalf("expected hero HasAllInEV=true, got %+v", heroRec)
	}
	if heroRec.EVNetBB <= 5 || heroRec.EVNetBB >= 10 {
		t.Fatalf("expected AA vs 23o preflop EVNetBB between 5 and 10, got %v", heroRec.EVNetBB)
	}

	if err := store.RecordCompletedHand(db, "EVRM01", "cash", completed); err != nil {
		t.Fatalf("record all-in hand: %v", err)
	}

	for _, p := range g.Players {
		p.Chips = 200
		p.SittingOut = false
	}
	if err := g.Start(); err != nil {
		t.Fatalf("hand 2 Start failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
		t.Fatalf("fold failed: %v", err)
	}
	foldHand := g.ConsumeCompletedHand()
	if foldHand == nil {
		t.Fatal("expected fold CompletedHand")
	}
	for _, rec := range foldHand.Players {
		if rec.HasAllInEV || rec.EVNetBB != rec.NetBB {
			t.Fatalf("expected fold hand EV == actual, got %+v", rec)
		}
	}
	if err := store.RecordCompletedHand(db, "EVRM01", "cash", foldHand); err != nil {
		t.Fatalf("record fold hand: %v", err)
	}

	req := httptest.NewRequest(http.MethodGet, "/api/dashboard", nil)
	req.AddCookie(heroCookie)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("dashboard failed: %d %s", w.Code, w.Body.String())
	}
	var dash types.DashboardResponse
	if err := json.Unmarshal(w.Body.Bytes(), &dash); err != nil {
		t.Fatalf("decode dashboard: %v", err)
	}
	if len(dash.ProfitCurve) != 2 {
		t.Fatalf("expected 2 profit curve points, got %d", len(dash.ProfitCurve))
	}
	if dash.Summary.EVNetBB == dash.Summary.NetBB {
		t.Fatalf("expected EVNetBB to differ from actual NetBB, got %+v", dash.Summary)
	}
	if dash.ProfitCurve[1].CumulativeEVBB == 0 {
		t.Fatalf("expected non-zero CumulativeEVBB, got %+v", dash.ProfitCurve[1])
	}
}

func TestActiveRoomLookupForReconnect(t *testing.T) {
	db := setupTestDB(t)
	defer func() { _ = db.Close() }()

	cfg := LoadConfig()
	srv := NewServer(db, cfg)
	srv.SetBypassAuth(false)
	defer srv.Close()

	handler := srv.Handler()

	body, _ := json.Marshal(map[string]string{"username": "reconn_user", "password": "password123"})
	reqReg := httptest.NewRequest(http.MethodPost, "/api/auth/register", bytes.NewBuffer(body))
	wReg := httptest.NewRecorder()
	handler.ServeHTTP(wReg, reqReg)
	if wReg.Code != http.StatusCreated {
		t.Fatalf("register failed: %d %s", wReg.Code, wReg.Body.String())
	}
	var out struct {
		UUID string `json:"uuid"`
	}
	_ = json.Unmarshal(wReg.Body.Bytes(), &out)
	var session *http.Cookie
	for _, c := range wReg.Result().Cookies() {
		if c.Name == "poker_session" {
			session = c
		}
	}

	r := srv.RoomManager().CreateRoom("RECN01", "Reconnect Table", out.UUID, 6, 10, 20, 5, 1000, 3, 20, "")
	_ = r.Sg.GetGame().AddPlayer(out.UUID, "reconn_user", 1000, 0)

	reqMe := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	reqMe.AddCookie(session)
	wMe := httptest.NewRecorder()
	handler.ServeHTTP(wMe, reqMe)
	if wMe.Code != http.StatusOK {
		t.Fatalf("me failed: %d %s", wMe.Code, wMe.Body.String())
	}
	var me struct {
		ActiveRoom *room.RoomInfo `json:"active_room"`
	}
	_ = json.Unmarshal(wMe.Body.Bytes(), &me)
	if me.ActiveRoom == nil || me.ActiveRoom.ID != "RECN01" {
		t.Fatalf("expected active_room RECN01 in /me, got %+v", me.ActiveRoom)
	}

	reqActive := httptest.NewRequest(http.MethodGet, "/api/rooms/active", nil)
	reqActive.AddCookie(session)
	wActive := httptest.NewRecorder()
	handler.ServeHTTP(wActive, reqActive)
	if wActive.Code != http.StatusOK {
		t.Fatalf("active room failed: %d %s", wActive.Code, wActive.Body.String())
	}
	var activeResp struct {
		ActiveRoom *room.RoomInfo `json:"active_room"`
	}
	_ = json.Unmarshal(wActive.Body.Bytes(), &activeResp)
	if activeResp.ActiveRoom == nil || activeResp.ActiveRoom.ID != "RECN01" {
		t.Fatalf("expected active_room RECN01 in /api/rooms/active, got %+v", activeResp.ActiveRoom)
	}

	r.Sg.Lock()
	_ = r.Sg.GetGame().RemovePlayer(out.UUID)
	r.Sg.Unlock()

	reqAfter := httptest.NewRequest(http.MethodGet, "/api/rooms/active", nil)
	reqAfter.AddCookie(session)
	wAfter := httptest.NewRecorder()
	handler.ServeHTTP(wAfter, reqAfter)
	var afterResp struct {
		ActiveRoom *room.RoomInfo `json:"active_room"`
	}
	_ = json.Unmarshal(wAfter.Body.Bytes(), &afterResp)
	if afterResp.ActiveRoom != nil {
		t.Fatalf("expected nil active_room after standing, got %+v", afterResp.ActiveRoom)
	}
}
