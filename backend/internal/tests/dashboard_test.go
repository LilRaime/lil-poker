package tests

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"lil-poker/internal/api"
	"lil-poker/internal/card"
	"lil-poker/internal/game"
	"lil-poker/internal/types"
)

func TestGameTelemetry_MultiStreetRiverFold(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p1", "Alice", 1000, 0)
	_ = g.AddPlayer("p2", "Bob", 1000, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}

	// Pre-Flop: active raises to 40, other calls
	pPre1 := g.ActivePlayerID
	if err := g.Act(pPre1, game.ActionRaise, 40); err != nil {
		t.Fatalf("preflop raise failed: %v", err)
	}
	pPre2 := g.ActivePlayerID
	if err := g.Act(pPre2, game.ActionCall, 0); err != nil {
		t.Fatalf("preflop call failed: %v", err)
	}
	if g.Phase != game.PhaseFlop {
		t.Fatalf("expected Flop, got %s", g.Phase)
	}

	// Flop: check, check
	if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
		t.Fatalf("flop check 1 failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
		t.Fatalf("flop check 2 failed: %v", err)
	}
	if g.Phase != game.PhaseTurn {
		t.Fatalf("expected Turn, got %s", g.Phase)
	}

	// Turn: bet 50, call
	if err := g.Act(g.ActivePlayerID, game.ActionRaise, 50); err != nil {
		t.Fatalf("turn bet failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCall, 0); err != nil {
		t.Fatalf("turn call failed: %v", err)
	}
	if g.Phase != game.PhaseRiver {
		t.Fatalf("expected River, got %s", g.Phase)
	}

	// River: bet 100, fold
	riverBettor := g.ActivePlayerID
	if err := g.Act(riverBettor, game.ActionRaise, 100); err != nil {
		t.Fatalf("river bet failed: %v", err)
	}
	riverFolder := g.ActivePlayerID
	if err := g.Act(riverFolder, game.ActionFold, 0); err != nil {
		t.Fatalf("river fold failed: %v", err)
	}

	if g.Phase != game.PhaseWaiting {
		t.Fatalf("expected Waiting after fold, got %s", g.Phase)
	}

	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected non-nil CompletedHand")
	}
	if g.ConsumeCompletedHand() != nil {
		t.Fatal("expected second ConsumeCompletedHand() to return nil")
	}

	if completed.ReachedPhase != "river" {
		t.Errorf("expected ReachedPhase=river, got %q", completed.ReachedPhase)
	}
	if len(completed.Board) != 5 {
		t.Errorf("expected 5 board cards, got %d", len(completed.Board))
	}
	if completed.PotTotal != 180 {
		t.Errorf("expected PotTotal=180 (uncalled river bet excluded), got %d", completed.PotTotal)
	}
	if len(completed.Players) != 2 {
		t.Fatalf("expected 2 player records, got %d", len(completed.Players))
	}

	netSum := 0
	positions := make(map[string]bool)
	byID := make(map[string]game.HandPlayerRecord)
	for _, rec := range completed.Players {
		netSum += rec.NetChips
		positions[rec.Position] = true
		byID[rec.PlayerID] = rec
	}
	if netSum != 0 {
		t.Errorf("expected zero-sum NetChips, got %d", netSum)
	}
	if !positions["BTN"] || !positions["BB"] {
		t.Errorf("expected BTN and BB positions, got %v", positions)
	}

	winRec := byID[riverBettor]
	loseRec := byID[riverFolder]
	if !winRec.WonHand || winRec.NetChips != 90 || winRec.NetBB != 4.5 {
		t.Errorf("unexpected winner record: %+v", winRec)
	}
	if loseRec.WonHand || loseRec.NetChips != -90 || loseRec.NetBB != -4.5 {
		t.Errorf("unexpected loser record: %+v", loseRec)
	}
	if loseRec.FoldedPhase != "river" {
		t.Errorf("expected FoldedPhase=river, got %q", loseRec.FoldedPhase)
	}
	if !winRec.SawFlop || !winRec.SawTurn || !winRec.SawRiver || winRec.WentToShowdown {
		t.Errorf("unexpected street flags on winner: %+v", winRec)
	}
	if !loseRec.SawFlop || !loseRec.SawTurn || !loseRec.SawRiver || loseRec.WentToShowdown {
		t.Errorf("unexpected street flags on loser: %+v", loseRec)
	}

	var foundRiverFold bool
	for _, a := range completed.Actions {
		if a.PlayerID == riverFolder && a.Phase == "river" && a.Action == "fold" {
			foundRiverFold = true
			if !a.FacingBet || a.ToCall != 100 || a.IsAggressive {
				t.Errorf("unexpected river fold action metadata: %+v", a)
			}
		}
	}
	if !foundRiverFold {
		t.Error("expected to find river fold action in CompletedHand.Actions")
	}
}

func TestGameTelemetry_UncalledAllInShowdown(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("big", "BigStack", 1000, 0)
	_ = g.AddPlayer("short", "ShortStack", 100, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}

	// Play passively to River so board is dealt and we can assign deterministic hands.
	if err := g.Act(g.ActivePlayerID, game.ActionCall, 0); err != nil {
		t.Fatalf("preflop call failed: %v", err)
	}
	if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
		t.Fatalf("preflop check failed: %v", err)
	}
	// Flop & Turn checks
	for i := 0; i < 4; i++ {
		if err := g.Act(g.ActivePlayerID, game.ActionCheck, 0); err != nil {
			t.Fatalf("check %d failed: %v", i, err)
		}
	}
	if g.Phase != game.PhaseRiver {
		t.Fatalf("expected River, got %s", g.Phase)
	}

	g.Board = []card.Card{
		card.New(card.Two, card.Spades),
		card.New(card.Three, card.Hearts),
		card.New(card.Four, card.Diamonds),
		card.New(card.Nine, card.Clubs),
		card.New(card.Jack, card.Spades),
	}
	for _, p := range g.Players {
		if p.ID == "big" {
			p.Hole = []card.Card{card.New(card.Seven, card.Clubs), card.New(card.Eight, card.Diamonds)}
		} else {
			p.Hole = []card.Card{card.New(card.Ace, card.Spades), card.New(card.Ace, card.Hearts)}
		}
	}

	if g.ActivePlayerID == "short" {
		if err := g.Act("short", game.ActionCheck, 0); err != nil {
			t.Fatalf("short check failed: %v", err)
		}
	}
	if err := g.Act("big", game.ActionAllIn, 0); err != nil {
		t.Fatalf("big all-in failed: %v", err)
	}
	if err := g.Act("short", game.ActionCall, 0); err != nil {
		t.Fatalf("short call failed: %v", err)
	}

	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected completed hand")
	}

	byID := make(map[string]game.HandPlayerRecord)
	for _, rec := range completed.Players {
		byID[rec.PlayerID] = rec
	}

	bigRec := byID["big"]
	shortRec := byID["short"]

	if bigRec.InvestedChips != 100 || bigRec.WonChips != 0 || bigRec.NetChips != -100 {
		t.Errorf("unexpected big stack record (uncalled chips should be excluded): %+v", bigRec)
	}
	if bigRec.WonHand || bigRec.WonAtShowdown || !bigRec.WentToShowdown {
		t.Errorf("big stack should lose at showdown without WonHand=true: %+v", bigRec)
	}
	if shortRec.InvestedChips != 100 || shortRec.WonChips != 200 || shortRec.NetChips != 100 {
		t.Errorf("unexpected short stack record: %+v", shortRec)
	}
	if !shortRec.WonHand || !shortRec.WonAtShowdown || !shortRec.WentToShowdown {
		t.Errorf("short stack should win at showdown: %+v", shortRec)
	}
	if completed.PotTotal != 200 {
		t.Errorf("expected effective PotTotal=200, got %d", completed.PotTotal)
	}
}

func TestGameTelemetry_InvalidActionNotRecorded(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p1", "Alice", 1000, 0)
	_ = g.AddPlayer("p2", "Bob", 1000, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}

	activeID := g.ActivePlayerID
	// Invalid check facing BB
	if err := g.Act(activeID, game.ActionCheck, 0); err == nil {
		t.Fatal("expected invalid check to fail")
	}
	// Invalid sub-min raise
	if err := g.Act(activeID, game.ActionRaise, 30); err == nil {
		t.Fatal("expected invalid raise to fail")
	}

	if err := g.Act(activeID, game.ActionFold, 0); err != nil {
		t.Fatalf("fold failed: %v", err)
	}

	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected completed hand")
	}
	if len(completed.Actions) != 1 {
		t.Fatalf("expected only 1 valid action recorded, got %d", len(completed.Actions))
	}
	for _, rec := range completed.Players {
		if rec.PlayerID == activeID {
			if rec.VPIP || rec.PFR {
				t.Errorf("invalid actions must not mark VPIP/PFR: %+v", rec)
			}
		}
	}
}

func TestGameTelemetry_AllInOnBlindsDuringStart(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p1", "Short", 10, 0)
	_ = g.AddPlayer("p2", "Deep", 1000, 1)

	if err := g.Start(); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	if g.Phase != game.PhaseWaiting {
		t.Fatalf("expected Waiting after blind all-in runout, got %s", g.Phase)
	}

	completed := g.ConsumeCompletedHand()
	if completed == nil {
		t.Fatal("expected completed hand after blind all-in runout")
	}
	if completed.ReachedPhase != "showdown" {
		t.Errorf("expected ReachedPhase=showdown, got %q", completed.ReachedPhase)
	}
	if completed.PotTotal != 20 {
		t.Errorf("expected PotTotal=20, got %d", completed.PotTotal)
	}
	netSum := 0
	for _, rec := range completed.Players {
		netSum += rec.NetChips
		if !rec.WentToShowdown {
			t.Errorf("expected WentToShowdown=true for %s", rec.PlayerID)
		}
	}
	if netSum != 0 {
		t.Errorf("expected zero-sum NetChips, got %d", netSum)
	}
}

func TestGameTelemetry_MidHandSitOutAndRemove(t *testing.T) {
	t.Run("SitOut", func(t *testing.T) {
		g := game.NewGame(10, 20)
		_ = g.AddPlayer("p1", "Alice", 1000, 0)
		_ = g.AddPlayer("p2", "Bob", 1000, 1)
		_ = g.AddPlayer("p3", "Carol", 1000, 2)

		if err := g.Start(); err != nil {
			t.Fatalf("Start failed: %v", err)
		}
		if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
			t.Fatalf("first fold failed: %v", err)
		}
		// Sit out the player who is NOT currently active
		var nonActiveID string
		for _, p := range g.Players {
			if !p.Folded && p.ID != g.ActivePlayerID {
				nonActiveID = p.ID
				break
			}
		}
		if err := g.SitOut(nonActiveID); err != nil {
			t.Fatalf("SitOut failed: %v", err)
		}

		completed := g.ConsumeCompletedHand()
		if completed == nil {
			t.Fatal("expected completed hand after passive sit-out")
		}
		if len(completed.Players) != 3 {
			t.Fatalf("expected all 3 dealt players in record, got %d", len(completed.Players))
		}
		for _, rec := range completed.Players {
			if rec.PlayerID == nonActiveID && rec.FoldedPhase != "preflop" {
				t.Errorf("expected FoldedPhase=preflop for sat-out player, got %q", rec.FoldedPhase)
			}
		}
	})

	t.Run("RemovePlayer", func(t *testing.T) {
		g := game.NewGame(10, 20)
		_ = g.AddPlayer("p1", "Alice", 1000, 0)
		_ = g.AddPlayer("p2", "Bob", 1000, 1)
		_ = g.AddPlayer("p3", "Carol", 1000, 2)

		if err := g.Start(); err != nil {
			t.Fatalf("Start failed: %v", err)
		}
		if err := g.Act(g.ActivePlayerID, game.ActionFold, 0); err != nil {
			t.Fatalf("first fold failed: %v", err)
		}
		var nonActiveID string
		for _, p := range g.Players {
			if !p.Folded && p.ID != g.ActivePlayerID {
				nonActiveID = p.ID
				break
			}
		}
		if err := g.RemovePlayer(nonActiveID); err != nil {
			t.Fatalf("RemovePlayer failed: %v", err)
		}

		completed := g.ConsumeCompletedHand()
		if completed == nil {
			t.Fatal("expected completed hand after RemovePlayer")
		}
		if len(completed.Players) != 3 {
			t.Fatalf("expected all 3 dealt players in record even after removal, got %d", len(completed.Players))
		}
		netSum := 0
		for _, rec := range completed.Players {
			netSum += rec.NetChips
			if rec.PlayerID == nonActiveID && rec.FoldedPhase != "preflop" {
				t.Errorf("expected FoldedPhase=preflop for removed player, got %q", rec.FoldedPhase)
			}
		}
		if netSum != 0 {
			t.Errorf("expected zero-sum NetChips, got %d", netSum)
		}
	})
}

func seatRegisteredPlayer(t *testing.T, handler http.Handler, uuidStr, roomID string) {
	t.Helper()
	seatReq := AddPlayerRequest{UUID: uuidStr}
	bodySeat, _ := json.Marshal(seatReq)
	reqSeat := httptest.NewRequest("POST", "/api/game/players?room="+roomID, bytes.NewBuffer(bodySeat))
	wSeat := httptest.NewRecorder()
	handler.ServeHTTP(wSeat, reqSeat)
	if wSeat.Code != http.StatusCreated {
		t.Fatalf("failed to seat player %s: status %d, body: %s", uuidStr, wSeat.Code, wSeat.Body.String())
	}
}

func apiAct(t *testing.T, handler http.Handler, roomID, playerID, action string, amount int) GameStateResponse {
	t.Helper()
	body, _ := json.Marshal(ActRequest{PlayerID: playerID, Action: action, Amount: amount})
	req := httptest.NewRequest("POST", "/api/game/act?room="+roomID, bytes.NewBuffer(body))
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("act(%s, %s, %d) failed: status %d, body: %s", playerID, action, amount, w.Code, w.Body.String())
	}
	var resp GameStateResponse
	if err := json.NewDecoder(w.Body).Decode(&resp); err != nil {
		t.Fatalf("decode act response failed: %v", err)
	}
	return resp
}

func apiStart(t *testing.T, handler http.Handler, roomID string) GameStateResponse {
	t.Helper()
	req := httptest.NewRequest("POST", "/api/game/start?room="+roomID, nil)
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("start failed: status %d, body: %s", w.Code, w.Body.String())
	}
	var resp GameStateResponse
	if err := json.NewDecoder(w.Body).Decode(&resp); err != nil {
		t.Fatalf("decode start response failed: %v", err)
	}
	return resp
}

func TestDashboardAPI_EndToEnd(t *testing.T) {
	db := setupTestDB(t)
	if db == nil {
		return
	}
	server := NewServer(db, LoadConfig())
	handler := server.Handler()

	// Cash room (starting_chips = 0)
	cashZero := 0
	cashBody, _ := json.Marshal(api.CreateRoomRequest{
		Name:          "Cash Table",
		SmallBlind:    10,
		BigBlind:      20,
		StartingChips: &cashZero,
	})
	reqCash := httptest.NewRequest("POST", "/api/rooms", bytes.NewBuffer(cashBody))
	wCash := httptest.NewRecorder()
	handler.ServeHTTP(wCash, reqCash)
	if wCash.Code != http.StatusCreated {
		t.Fatalf("failed to create cash room: %d %s", wCash.Code, wCash.Body.String())
	}
	var cashRoom RoomInfo
	_ = json.NewDecoder(wCash.Body).Decode(&cashRoom)

	p1ID := registerAndSeatPlayer(t, handler, "dash_p1", cashRoom.ID)
	p2ID := registerAndSeatPlayer(t, handler, "dash_p2", cashRoom.ID)

	// Hand 1 (Cash): play to River, p1 always VPIPs preflop and folds on river facing a bet
	state := apiStart(t, handler, cashRoom.ID)
	if state.ActivePlayerID == p1ID {
		state = apiAct(t, handler, cashRoom.ID, p1ID, "call", 0)
		state = apiAct(t, handler, cashRoom.ID, p2ID, "check", 0)
	} else {
		state = apiAct(t, handler, cashRoom.ID, p2ID, "raise", 40)
		state = apiAct(t, handler, cashRoom.ID, p1ID, "call", 0)
	}
	// Flop & Turn checks
	for i := 0; i < 4; i++ {
		state = apiAct(t, handler, cashRoom.ID, state.ActivePlayerID, "check", 0)
	}
	// On River, make sure p2 bets and p1 folds
	if state.ActivePlayerID == p1ID {
		state = apiAct(t, handler, cashRoom.ID, p1ID, "check", 0)
	}
	state = apiAct(t, handler, cashRoom.ID, p2ID, "raise", 40)
	state = apiAct(t, handler, cashRoom.ID, p1ID, "fold", 0)
	if state.Phase != "Waiting" {
		t.Fatalf("expected Waiting after hand 1, got %s", state.Phase)
	}

	// Hand 2 (Cash): p1 raises preflop and p2 folds
	state = apiStart(t, handler, cashRoom.ID)
	if state.ActivePlayerID == p1ID {
		state = apiAct(t, handler, cashRoom.ID, p1ID, "raise", 60)
		_ = apiAct(t, handler, cashRoom.ID, p2ID, "fold", 0)
	} else {
		state = apiAct(t, handler, cashRoom.ID, p2ID, "call", 0)
		state = apiAct(t, handler, cashRoom.ID, p1ID, "raise", 60)
		_ = apiAct(t, handler, cashRoom.ID, p2ID, "fold", 0)
	}

	// Tournament room (starting_chips = 1000)
	tourneyChips := 1000
	tBody, _ := json.Marshal(api.CreateRoomRequest{
		Name:          "Tourney Table",
		SmallBlind:    10,
		BigBlind:      20,
		StartingChips: &tourneyChips,
	})
	reqT := httptest.NewRequest("POST", "/api/rooms", bytes.NewBuffer(tBody))
	wT := httptest.NewRecorder()
	handler.ServeHTTP(wT, reqT)
	if wT.Code != http.StatusCreated {
		t.Fatalf("failed to create tournament room: %d %s", wT.Code, wT.Body.String())
	}
	var tRoom RoomInfo
	_ = json.NewDecoder(wT.Body).Decode(&tRoom)

	seatRegisteredPlayer(t, handler, p1ID, tRoom.ID)
	seatRegisteredPlayer(t, handler, p2ID, tRoom.ID)

	// Hand 3 (Tournament): showdown, p1 always VPIPs preflop
	state = apiStart(t, handler, tRoom.ID)
	if state.ActivePlayerID == p1ID {
		state = apiAct(t, handler, tRoom.ID, p1ID, "call", 0)
		state = apiAct(t, handler, tRoom.ID, p2ID, "check", 0)
	} else {
		state = apiAct(t, handler, tRoom.ID, p2ID, "raise", 40)
		state = apiAct(t, handler, tRoom.ID, p1ID, "call", 0)
	}
	for i := 0; i < 6; i++ {
		state = apiAct(t, handler, tRoom.ID, state.ActivePlayerID, "check", 0)
	}
	if state.Phase != "Waiting" {
		t.Fatalf("expected Waiting after showdown hand 3, got %s", state.Phase)
	}

	// Fetch overall dashboard for p1
	reqDash := httptest.NewRequest("GET", "/api/dashboard?uuid="+p1ID, nil)
	wDash := httptest.NewRecorder()
	handler.ServeHTTP(wDash, reqDash)
	if wDash.Code != http.StatusOK {
		t.Fatalf("GET /api/dashboard failed: %d %s", wDash.Code, wDash.Body.String())
	}

	var dash types.DashboardResponse
	if err := json.NewDecoder(wDash.Body).Decode(&dash); err != nil {
		t.Fatalf("decode dashboard failed: %v", err)
	}

	if dash.Summary.HandsPlayed != 3 {
		t.Errorf("expected 3 hands played, got %d", dash.Summary.HandsPlayed)
	}
	if dash.Summary.VPIPPct != 100 {
		t.Errorf("expected VPIPPct=100, got %v", dash.Summary.VPIPPct)
	}
	if dash.Streets.River.Folds != 1 {
		t.Errorf("expected 1 river fold, got %d", dash.Streets.River.Folds)
	}
	if dash.Streets.River.FoldToBetPct != 100 {
		t.Errorf("expected river FoldToBetPct=100, got %v", dash.Streets.River.FoldToBetPct)
	}
	if len(dash.Positions) == 0 {
		t.Error("expected non-empty positions breakdown")
	}
	if len(dash.ProfitCurve) != 3 {
		t.Fatalf("expected 3 profit curve points, got %d", len(dash.ProfitCurve))
	}
	if dash.ProfitCurve[len(dash.ProfitCurve)-1].CumulativeChips != dash.Summary.NetChips {
		t.Errorf("profit curve cumulative (%d) != summary.net_chips (%d)",
			dash.ProfitCurve[len(dash.ProfitCurve)-1].CumulativeChips, dash.Summary.NetChips)
	}

	// Filter by mode=cash
	reqCashDash := httptest.NewRequest("GET", "/api/dashboard?uuid="+p1ID+"&mode=cash", nil)
	wCashDash := httptest.NewRecorder()
	handler.ServeHTTP(wCashDash, reqCashDash)
	var cashDash types.DashboardResponse
	_ = json.NewDecoder(wCashDash.Body).Decode(&cashDash)
	if cashDash.Summary.HandsPlayed != 2 {
		t.Errorf("expected 2 cash hands, got %d", cashDash.Summary.HandsPlayed)
	}

	// Filter by mode=tournament
	reqTDash := httptest.NewRequest("GET", "/api/dashboard?uuid="+p1ID+"&mode=tournament", nil)
	wTDash := httptest.NewRecorder()
	handler.ServeHTTP(wTDash, reqTDash)
	var tDash types.DashboardResponse
	_ = json.NewDecoder(wTDash.Body).Decode(&tDash)
	if tDash.Summary.HandsPlayed != 1 {
		t.Errorf("expected 1 tournament hand, got %d", tDash.Summary.HandsPlayed)
	}

	// Invalid filter returns 400
	reqBad := httptest.NewRequest("GET", "/api/dashboard?uuid="+p1ID+"&mode=invalid", nil)
	wBad := httptest.NewRecorder()
	handler.ServeHTTP(wBad, reqBad)
	if wBad.Code != http.StatusBadRequest {
		t.Errorf("expected 400 on invalid mode, got %d", wBad.Code)
	}

	// Paginated hands endpoint
	reqHands := httptest.NewRequest("GET", "/api/dashboard/hands?uuid="+p1ID+"&limit=2&offset=1", nil)
	wHands := httptest.NewRecorder()
	handler.ServeHTTP(wHands, reqHands)
	if wHands.Code != http.StatusOK {
		t.Fatalf("GET /api/dashboard/hands failed: %d %s", wHands.Code, wHands.Body.String())
	}
	var handsResp types.DashboardHandsResponse
	if err := json.NewDecoder(wHands.Body).Decode(&handsResp); err != nil {
		t.Fatalf("decode hands response failed: %v", err)
	}
	if handsResp.Total != 3 || len(handsResp.Hands) != 2 {
		t.Errorf("expected total=3 and 2 returned hands, got total=%d len=%d", handsResp.Total, len(handsResp.Hands))
	}
}

func TestDashboardAPI_EmptyUserAndAuth(t *testing.T) {
	db := setupTestDB(t)
	if db == nil {
		return
	}

	// Server with bypassAuth=true to create user and check empty dashboard
	server := NewServer(db, LoadConfig())
	handler := server.Handler()

	regBody, _ := json.Marshal(AuthRequest{Username: "empty_dash_user", Password: "testpassword"})
	reqReg := httptest.NewRequest("POST", "/api/auth/register", bytes.NewBuffer(regBody))
	wReg := httptest.NewRecorder()
	handler.ServeHTTP(wReg, reqReg)
	if wReg.Code != http.StatusCreated {
		t.Fatalf("register failed: %d %s", wReg.Code, wReg.Body.String())
	}
	var regRes map[string]interface{}
	_ = json.NewDecoder(wReg.Body).Decode(&regRes)
	uuidStr := regRes["uuid"].(string)

	reqEmpty := httptest.NewRequest("GET", "/api/dashboard?uuid="+uuidStr, nil)
	wEmpty := httptest.NewRecorder()
	handler.ServeHTTP(wEmpty, reqEmpty)
	if wEmpty.Code != http.StatusOK {
		t.Fatalf("expected 200 for empty dashboard, got %d: %s", wEmpty.Code, wEmpty.Body.String())
	}

	var rawMap map[string]interface{}
	if err := json.Unmarshal(wEmpty.Body.Bytes(), &rawMap); err != nil {
		t.Fatalf("unmarshal raw JSON failed: %v", err)
	}
	for _, key := range []string{"positions", "profit_curve", "recent_hands"} {
		arr, ok := rawMap[key].([]interface{})
		if !ok {
			t.Errorf("expected %q to be a JSON array, got %T (%v)", key, rawMap[key], rawMap[key])
		} else if len(arr) != 0 {
			t.Errorf("expected %q to be empty, got %d items", key, len(arr))
		}
	}

	// Auth enforced when bypassAuth is false
	authServer := api.NewServer(db, LoadConfig())
	authHandler := authServer.Handler()
	reqUnauth := httptest.NewRequest("GET", "/api/dashboard", nil)
	wUnauth := httptest.NewRecorder()
	authHandler.ServeHTTP(wUnauth, reqUnauth)
	if wUnauth.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 when unauthenticated, got %d", wUnauth.Code)
	}

	reqUnauthHands := httptest.NewRequest("GET", "/api/dashboard/hands", nil)
	wUnauthHands := httptest.NewRecorder()
	authHandler.ServeHTTP(wUnauthHands, reqUnauthHands)
	if wUnauthHands.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 for /api/dashboard/hands when unauthenticated, got %d", wUnauthHands.Code)
	}
}
