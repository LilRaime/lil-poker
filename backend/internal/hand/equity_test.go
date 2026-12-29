package hand

import (
	"math"
	"testing"

	"lil-poker/internal/card"
)

func TestComputeStreetEquitiesPreflopAndRiver(t *testing.T) {
	players := []EquityPlayer{
		{ID: "aa", Hole: []card.Card{card.New(card.Ace, card.Spades), card.New(card.Ace, card.Hearts)}},
		{ID: "kk", Hole: []card.Card{card.New(card.King, card.Spades), card.New(card.King, card.Hearts)}},
	}
	board := []card.Card{
		card.New(card.Two, card.Clubs),
		card.New(card.Seven, card.Diamonds),
		card.New(card.Nine, card.Clubs),
		card.New(card.Four, card.Spades),
		card.New(card.Jack, card.Diamonds),
	}

	res := ComputeStreetEquities(players, board)
	if res == nil {
		t.Fatal("expected non-nil equity map")
	}
	if res["preflop"]["aa"].EquityPct <= 70 || res["preflop"]["aa"].EquityPct >= 92 {
		t.Fatalf("unexpected AA vs KK preflop equity: %+v", res["preflop"])
	}
	sum := res["preflop"]["aa"].EquityPct + res["preflop"]["kk"].EquityPct
	if math.Abs(sum-100.0) > 0.2 {
		t.Fatalf("expected preflop sum ~100, got %v", sum)
	}
	if res["river"]["aa"].EquityPct != 100.0 || res["river"]["kk"].EquityPct != 0.0 {
		t.Fatalf("unexpected river equity: %+v", res["river"])
	}
	if res["river"]["aa"].Outs != 0 || res["river"]["kk"].Outs != 0 {
		t.Fatalf("expected 0 outs on river, got %+v", res["river"])
	}

	res2 := ComputeStreetEquities(players, board)
	if res["preflop"]["aa"].EquityPct != res2["preflop"]["aa"].EquityPct {
		t.Fatalf("expected deterministic preflop monte carlo, got %v vs %v", res["preflop"]["aa"].EquityPct, res2["preflop"]["aa"].EquityPct)
	}
}

func TestComputeStreetEquitiesFlushDrawOutsAndSplit(t *testing.T) {
	draw := EquityPlayer{ID: "draw", Hole: []card.Card{card.New(card.Jack, card.Hearts), card.New(card.Three, card.Hearts)}}
	made := EquityPlayer{ID: "made", Hole: []card.Card{card.New(card.Queen, card.Spades), card.New(card.Queen, card.Diamonds)}}
	board := []card.Card{
		card.New(card.Seven, card.Hearts),
		card.New(card.Nine, card.Hearts),
		card.New(card.Two, card.Clubs),
		card.New(card.Four, card.Spades),
	}

	res := ComputeStreetEquities([]EquityPlayer{draw, made}, board)
	if res["turn"]["draw"].Outs != 9 {
		t.Fatalf("expected exactly 9 flush outs on turn, got %d", res["turn"]["draw"].Outs)
	}
	if res["flop"]["draw"].Outs != 9 {
		t.Fatalf("expected 9 turn flush outs on flop, got %d", res["flop"]["draw"].Outs)
	}
	expectedTurnEq := round1(9.0 * 100.0 / 44.0)
	if res["turn"]["draw"].EquityPct != expectedTurnEq {
		t.Fatalf("expected turn equity %v, got %v", expectedTurnEq, res["turn"]["draw"].EquityPct)
	}

	dirtyMade := EquityPlayer{ID: "set", Hole: []card.Card{card.New(card.Two, card.Spades), card.New(card.Two, card.Diamonds)}}
	dirtyDraw := EquityPlayer{ID: "fd", Hole: []card.Card{card.New(card.Ace, card.Hearts), card.New(card.King, card.Hearts)}}
	dirtyRes := ComputeStreetEquities([]EquityPlayer{dirtyDraw, dirtyMade}, board)
	if dirtyRes["turn"]["fd"].Outs != 7 {
		t.Fatalf("expected 7 clean flush outs against a set (2h and 4h fill up), got %d", dirtyRes["turn"]["fd"].Outs)
	}

	splitPlayers := []EquityPlayer{
		{ID: "p1", Hole: []card.Card{card.New(card.Two, card.Spades), card.New(card.Three, card.Spades)}},
		{ID: "p2", Hole: []card.Card{card.New(card.Two, card.Hearts), card.New(card.Three, card.Hearts)}},
	}
	royalBoard := []card.Card{
		card.New(card.Ten, card.Clubs),
		card.New(card.Jack, card.Clubs),
		card.New(card.Queen, card.Clubs),
		card.New(card.King, card.Clubs),
		card.New(card.Ace, card.Clubs),
	}
	split := ComputeStreetEquities(splitPlayers, royalBoard)
	if split["river"]["p1"].EquityPct != 50.0 || split["river"]["p2"].EquityPct != 50.0 {
		t.Fatalf("expected 50/50 split pot equity, got %+v", split["river"])
	}

	if ComputeStreetEquities(splitPlayers[:1], royalBoard) != nil {
		t.Fatal("expected nil for fewer than 2 players")
	}
	dup := []EquityPlayer{
		{ID: "a", Hole: []card.Card{card.New(card.Ace, card.Spades), card.New(card.King, card.Spades)}},
		{ID: "b", Hole: []card.Card{card.New(card.Ace, card.Spades), card.New(card.Queen, card.Spades)}},
	}
	if ComputeStreetEquities(dup, royalBoard) != nil {
		t.Fatal("expected nil for duplicate hole card")
	}
}

func TestComputeBoardEquityZeroSumAndExact(t *testing.T) {
	players := []EquityPlayer{
		{ID: "aa", Hole: []card.Card{card.New(card.Ace, card.Spades), card.New(card.Ace, card.Hearts)}},
		{ID: "kk", Hole: []card.Card{card.New(card.King, card.Spades), card.New(card.King, card.Hearts)}},
	}
	fullBoard := []card.Card{
		card.New(card.Two, card.Clubs),
		card.New(card.Seven, card.Diamonds),
		card.New(card.Nine, card.Clubs),
		card.New(card.Four, card.Spades),
		card.New(card.Jack, card.Diamonds),
	}

	for _, count := range []int{0, 3, 4, 5} {
		eq := ComputeBoardEquity(players, fullBoard[:count])
		if eq == nil {
			t.Fatalf("expected non-nil equity for board len %d", count)
		}
		sum := eq["aa"] + eq["kk"]
		if math.Abs(sum-1.0) > 1e-9 {
			t.Fatalf("board len %d: expected sum 1.0, got %v", count, sum)
		}
		if eq["aa"] <= 0.7 {
			t.Fatalf("board len %d: expected AA equity > 0.7, got %v", count, eq["aa"])
		}
	}
	if ComputeBoardEquity(players, fullBoard[:2]) != nil {
		t.Fatal("expected nil for invalid board length 2")
	}
}
