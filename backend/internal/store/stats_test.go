package store

import (
	"encoding/json"
	"math"
	"testing"
	"time"
)

func TestBuildStreetActionStats(t *testing.T) {
	stats := buildStreetActionStats(rawStreetCounts{
		total:           20,
		folds:           9,
		checks:          5,
		calls:           3,
		raises:          2,
		allIns:          1,
		aggressive:      3,
		facingBet:       12,
		foldsFacingBet:  9,
		callsFacingBet:  3,
		raisesFacingBet: 0,
	})

	if stats.TotalActions != 20 {
		t.Fatalf("expected TotalActions=20, got %d", stats.TotalActions)
	}
	if stats.FoldPct != 45.0 {
		t.Errorf("expected FoldPct=45.0, got %v", stats.FoldPct)
	}
	if stats.CheckPct != 25.0 {
		t.Errorf("expected CheckPct=25.0, got %v", stats.CheckPct)
	}
	if stats.CallPct != 15.0 {
		t.Errorf("expected CallPct=15.0, got %v", stats.CallPct)
	}
	if stats.RaisePct != 10.0 {
		t.Errorf("expected RaisePct=10.0, got %v", stats.RaisePct)
	}
	if stats.AllInPct != 5.0 {
		t.Errorf("expected AllInPct=5.0, got %v", stats.AllInPct)
	}
	if stats.FacingBetCount != 12 {
		t.Errorf("expected FacingBetCount=12, got %d", stats.FacingBetCount)
	}
	if stats.FoldToBetPct != 75.0 {
		t.Errorf("expected FoldToBetPct=75.0, got %v", stats.FoldToBetPct)
	}
	if stats.CallToBetPct != 25.0 {
		t.Errorf("expected CallToBetPct=25.0, got %v", stats.CallToBetPct)
	}
	if stats.RaiseToBetPct != 0.0 {
		t.Errorf("expected RaiseToBetPct=0.0, got %v", stats.RaiseToBetPct)
	}
	if stats.AggressionFactor != 1.0 {
		t.Errorf("expected AggressionFactor=1.0, got %v", stats.AggressionFactor)
	}
	if stats.AggressionFreqPct != 15.0 {
		t.Errorf("expected AggressionFreqPct=15.0, got %v", stats.AggressionFreqPct)
	}
}

func TestBuildStreetActionStatsZeroSafe(t *testing.T) {
	stats := buildStreetActionStats(rawStreetCounts{})
	if stats.FoldPct != 0 || stats.AggressionFactor != 0 || stats.FoldToBetPct != 0 {
		t.Errorf("expected zero values, got %+v", stats)
	}
	data, err := json.Marshal(stats)
	if err != nil {
		t.Fatalf("failed to marshal empty street stats: %v", err)
	}
	if len(data) == 0 {
		t.Fatal("expected non-empty JSON")
	}

	aggrNoCalls := buildStreetActionStats(rawStreetCounts{
		total:      2,
		raises:     2,
		aggressive: 2,
	})
	if aggrNoCalls.AggressionFactor != 2.0 {
		t.Errorf("expected AggressionFactor=2.0 with 0 calls, got %v", aggrNoCalls.AggressionFactor)
	}
}

func TestPeriodCutoffAndHelpers(t *testing.T) {
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)

	for _, p := range []string{"", "all"} {
		c, err := periodCutoff(p, now)
		if err != nil {
			t.Fatalf("periodCutoff(%q) error: %v", p, err)
		}
		if c != nil {
			t.Errorf("expected nil cutoff for %q, got %v", p, c)
		}
	}

	c24, err := periodCutoff("24h", now)
	if err != nil || c24 == nil || !c24.Equal(now.Add(-24*time.Hour)) {
		t.Errorf("unexpected 24h cutoff: %v, err=%v", c24, err)
	}

	c7, err := periodCutoff("7d", now)
	if err != nil || c7 == nil || !c7.Equal(now.Add(-7*24*time.Hour)) {
		t.Errorf("unexpected 7d cutoff: %v, err=%v", c7, err)
	}

	c30, err := periodCutoff("30d", now)
	if err != nil || c30 == nil || !c30.Equal(now.Add(-30*24*time.Hour)) {
		t.Errorf("unexpected 30d cutoff: %v, err=%v", c30, err)
	}

	if _, err := periodCutoff("1y", now); err == nil {
		t.Error("expected error for invalid period")
	}

	if got := round2(math.NaN()); got != 0 {
		t.Errorf("expected round2(NaN)=0, got %v", got)
	}
	if got := round2(math.Inf(1)); got != 0 {
		t.Errorf("expected round2(+Inf)=0, got %v", got)
	}
	if got := pct(1, 3); got != 33.33 {
		t.Errorf("expected pct(1,3)=33.33, got %v", got)
	}
	if got := pct(1, 0); got != 0 {
		t.Errorf("expected pct(1,0)=0, got %v", got)
	}
}

func TestNormalizeStartingHand(t *testing.T) {
	cases := []struct {
		cards []string
		want  string
	}{
		{[]string{"A♠", "A♥"}, "AA"},
		{[]string{"K♠", "A♠"}, "AKs"},
		{[]string{"A♥", "10♥"}, "ATs"},
		{[]string{"9♣", "K♦"}, "K9o"},
		{[]string{"Td", "Jc"}, "JTo"},
		{[]string{"2s", "2c"}, "22"},
		{[]string{"As"}, ""},
		{[]string{"XX", "YY"}, ""},
	}
	for _, tc := range cases {
		if got := NormalizeStartingHand(tc.cards); got != tc.want {
			t.Errorf("NormalizeStartingHand(%v) = %q, want %q", tc.cards, got, tc.want)
		}
	}
}
