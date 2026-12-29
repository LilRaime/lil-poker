package tests

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"

	"lil-poker/internal/card"
	"lil-poker/internal/deck"
	"lil-poker/internal/game"
	"lil-poker/internal/hand"
	"lil-poker/internal/room"
)

func TestFourOfAKindRankString(t *testing.T) {
	if got := hand.FourOfAKind.String(); got != "Four of a Kind" {
		t.Fatalf("expected 'Four of a Kind', got %q", got)
	}
}

func TestAddPlayerSortsBySeatAndPreservesDealer(t *testing.T) {
	g := game.NewGame(10, 20)
	if err := g.AddPlayer("p3", "Seat3", 1000, 3); err != nil {
		t.Fatalf("add p3: %v", err)
	}
	if err := g.AddPlayer("p6", "Seat6", 1000, 6); err != nil {
		t.Fatalf("add p6: %v", err)
	}
	g.DealerIdx = 1
	if err := g.AddPlayer("p1", "Seat1", 1000, 1); err != nil {
		t.Fatalf("add p1: %v", err)
	}

	if len(g.Players) != 3 {
		t.Fatalf("expected 3 players, got %d", len(g.Players))
	}
	expectedSeats := []int{1, 3, 6}
	for i, seat := range expectedSeats {
		if g.Players[i].Seat != seat {
			t.Errorf("index %d: expected seat %d, got %d", i, seat, g.Players[i].Seat)
		}
	}
	if g.Players[g.DealerIdx].ID != "p6" {
		t.Errorf("expected dealer to remain p6, got %s", g.Players[g.DealerIdx].ID)
	}
}

func TestIncompleteAllInRaiseDoesNotReopenBetting(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p0", "P0", 1000, 0)
	_ = g.AddPlayer("p1", "P1", 1000, 1)
	_ = g.AddPlayer("p2", "P2", 150, 2)

	g.Phase = game.PhaseFlop
	g.Deck = deck.New()
	g.Board = []card.Card{
		card.New(card.Two, card.Clubs),
		card.New(card.Seven, card.Diamonds),
		card.New(card.Jack, card.Hearts),
	}
	g.CurrentBet = 0
	g.LastRaiseSize = 20
	g.DealerIdx = 0
	g.ActiveIdx = 0
	g.ActivePlayerID = "p0"

	if err := g.Act("p0", game.ActionRaise, 100); err != nil {
		t.Fatalf("p0 raise 100: %v", err)
	}
	if err := g.Act("p1", game.ActionCall, 0); err != nil {
		t.Fatalf("p1 call 100: %v", err)
	}
	if err := g.Act("p2", game.ActionAllIn, 0); err != nil {
		t.Fatalf("p2 short all-in 150: %v", err)
	}

	if g.CurrentBet != 150 {
		t.Fatalf("expected CurrentBet=150, got %d", g.CurrentBet)
	}
	if g.LastRaiseSize != 100 {
		t.Fatalf("expected LastRaiseSize to stay 100, got %d", g.LastRaiseSize)
	}
	if !g.Players[0].Acted || !g.Players[1].Acted {
		t.Fatalf("expected p0 and p1 to remain Acted=true after incomplete all-in")
	}

	if err := g.Act("p0", game.ActionRaise, 250); err == nil {
		t.Fatalf("expected p0 re-raise after incomplete all-in to be rejected")
	}
	if err := g.Act("p0", game.ActionAllIn, 0); err == nil {
		t.Fatalf("expected p0 all-in raise after incomplete all-in to be rejected")
	}
	if err := g.Act("p0", game.ActionCall, 0); err != nil {
		t.Fatalf("p0 call 150: %v", err)
	}
	if err := g.Act("p1", game.ActionCall, 0); err != nil {
		t.Fatalf("p1 call 150: %v", err)
	}
	if g.Phase != game.PhaseTurn {
		t.Fatalf("expected Turn phase, got %s", g.Phase)
	}
}

func TestShortAllInRaiseBelowCurrentBetDoesNotLowerCurrentBet(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p0", "P0", 1000, 0)
	_ = g.AddPlayer("p1", "P1", 40, 1)
	_ = g.AddPlayer("p2", "P2", 1000, 2)

	g.Phase = game.PhaseFlop
	g.Deck = deck.New()
	g.CurrentBet = 100
	g.LastRaiseSize = 100
	g.Players[0].Bet = 100
	g.Players[0].Acted = true
	g.Players[1].Bet = 0
	g.Players[2].Bet = 0
	g.Players[2].Acted = false
	g.ActiveIdx = 1
	g.ActivePlayerID = "p1"

	if err := g.Act("p1", game.ActionRaise, 40); err != nil {
		t.Fatalf("short all-in via ActionRaise failed: %v", err)
	}
	if g.CurrentBet != 100 {
		t.Errorf("expected CurrentBet to stay 100, got %d", g.CurrentBet)
	}
}

func TestOddChipAwardedClockwiseFromDealer(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p0", "P0", 1000, 0)
	_ = g.AddPlayer("p1", "P1", 1000, 1)
	_ = g.AddPlayer("p2", "P2", 1000, 2)

	g.Phase = game.PhaseRiver
	g.DealerIdx = 1
	g.Pot = 101
	g.Board = []card.Card{
		card.New(card.Ace, card.Spades),
		card.New(card.King, card.Hearts),
		card.New(card.Queen, card.Diamonds),
		card.New(card.Jack, card.Clubs),
		card.New(card.Ten, card.Spades),
	}
	for _, p := range g.Players {
		p.Hole = []card.Card{card.New(card.Two, card.Clubs), card.New(card.Three, card.Diamonds)}
	}
	g.Players[0].TotalContributed = 50
	g.Players[1].TotalContributed = 1
	g.Players[1].Folded = true
	g.Players[2].TotalContributed = 50

	g.Showdown()

	if g.Players[2].Chips != 1051 {
		t.Errorf("expected p2 (left of dealer) to get odd chip (1051), got %d", g.Players[2].Chips)
	}
	if g.Players[0].Chips != 1050 {
		t.Errorf("expected p0 to get 1050, got %d", g.Players[0].Chips)
	}
}

func TestSitOutWhileAllInDoesNotFold(t *testing.T) {
	g := game.NewGame(10, 20)
	_ = g.AddPlayer("p0", "P0", 1000, 0)
	_ = g.AddPlayer("p1", "P1", 1000, 1)
	_ = g.AddPlayer("p2", "P2", 1000, 2)

	g.Phase = game.PhaseFlop
	g.ActiveIdx = 0
	g.ActivePlayerID = "p0"
	g.Players[1].AllIn = true
	g.Players[1].Chips = 0

	if err := g.SitOut("p1"); err != nil {
		t.Fatalf("SitOut failed: %v", err)
	}
	if g.Players[1].Folded {
		t.Fatalf("all-in player must not be folded by SitOut")
	}
	if !g.Players[1].SittingOut {
		t.Fatalf("expected player to be marked SittingOut")
	}
}

func TestWsClientTrySendAfterCloseAndPayloadSlices(t *testing.T) {
	sg := room.NewSafeGame(10, 20)
	wsm := room.NewWSManager(sg, 1000)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		client := room.NewWsClient(conn, "p1", "Alice")
		wsm.Register(client)
		client.Close()
		if client.TrySend(sg.GetStatus("p1", 0, 1000)) {
			t.Errorf("TrySend after Close must return false")
		}
	}))
	defer srv.Close()

	wsURL := "ws" + strings.TrimPrefix(srv.URL, "http")
	conn, _, err := websocket.DefaultDialer.Dial(wsURL, nil)
	if err != nil {
		t.Fatalf("dial failed: %v", err)
	}
	defer func() { _ = conn.Close() }()

	done := make(chan struct{})
	srv2 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
		c, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		cl := room.NewWsClient(c, "p2", "Bob")
		wsm.Register(cl)
		close(done)
		msg := <-cl.Send
		if msg.Players == nil || msg.Board == nil {
			t.Errorf("expected non-nil Players and Board in %s payload", msg.Phase)
		}
	}))
	defer srv2.Close()

	wsURL2 := "ws" + strings.TrimPrefix(srv2.URL, "http")
	conn2, _, err := websocket.DefaultDialer.Dial(wsURL2, nil)
	if err != nil {
		t.Fatalf("dial2 failed: %v", err)
	}
	defer func() { _ = conn2.Close() }()
	<-done
	wsm.DisconnectPlayer("p2")
}
