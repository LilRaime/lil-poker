package game

import (
	"lil-poker/internal/hand"
	"time"
)

type RecordedAction struct {
	PlayerID     string
	Seq          int
	Phase        string
	Action       string
	Amount       int
	ToCall       int
	FacingBet    bool
	IsAggressive bool
	PotBefore    int
}

type HandPlayerRecord struct {
	PlayerID       string
	Position       string
	InvestedChips  int
	WonChips       int
	NetChips       int
	NetBB          float64
	WonHand        bool
	VPIP           bool
	PFR            bool
	SawFlop        bool
	SawTurn        bool
	SawRiver       bool
	WentToShowdown bool
	WonAtShowdown  bool
	FoldedPhase    string
	HandRank       string
}

type CompletedHand struct {
	HandNum      int
	SmallBlind   int
	BigBlind     int
	PotTotal     int
	Board        []string
	ReachedPhase string
	PlayedAt     time.Time
	Players      []HandPlayerRecord
	Actions      []RecordedAction
}

type handTracker struct {
	handNum      int
	smallBlind   int
	bigBlind     int
	reachedPhase string
	playerOrder  []string
	players      map[string]*HandPlayerRecord
	actions      []RecordedAction
}

func phaseKey(p Phase) string {
	switch p {
	case PhasePreFlop:
		return "preflop"
	case PhaseFlop:
		return "flop"
	case PhaseTurn:
		return "turn"
	case PhaseRiver:
		return "river"
	case PhaseShowdown:
		return "showdown"
	default:
		return ""
	}
}

func actionKey(a Action) string {
	switch a {
	case ActionFold:
		return "fold"
	case ActionCheck:
		return "check"
	case ActionCall:
		return "call"
	case ActionRaise:
		return "raise"
	case ActionAllIn:
		return "all_in"
	default:
		return ""
	}
}

func positionLabels(n int) []string {
	switch n {
	case 2:
		return []string{"BTN", "BB"}
	case 3:
		return []string{"BTN", "SB", "BB"}
	case 4:
		return []string{"BTN", "SB", "BB", "UTG"}
	case 5:
		return []string{"BTN", "SB", "BB", "UTG", "CO"}
	case 6:
		return []string{"BTN", "SB", "BB", "UTG", "HJ", "CO"}
	case 7:
		return []string{"BTN", "SB", "BB", "UTG", "MP", "HJ", "CO"}
	case 8:
		return []string{"BTN", "SB", "BB", "UTG", "UTG+1", "MP", "HJ", "CO"}
	default:
		return nil
	}
}

func (g *Game) startHandTracker() {
	g.lastCompletedHand = nil
	if len(g.Players) == 0 || g.DealerIdx < 0 || g.DealerIdx >= len(g.Players) {
		g.currentHand = nil
		return
	}

	var active []*Player
	for offset := 0; offset < len(g.Players); offset++ {
		idx := (g.DealerIdx + offset) % len(g.Players)
		p := g.Players[idx]
		if !p.Folded {
			active = append(active, p)
		}
	}

	labels := positionLabels(len(active))
	playersMap := make(map[string]*HandPlayerRecord, len(active))
	order := make([]string, len(active))
	for i, p := range active {
		pos := ""
		if i < len(labels) {
			pos = labels[i]
		}
		order[i] = p.ID
		playersMap[p.ID] = &HandPlayerRecord{
			PlayerID: p.ID,
			Position: pos,
		}
	}

	g.currentHand = &handTracker{
		handNum:      g.HandCount,
		smallBlind:   g.SmallBlind,
		bigBlind:     g.BigBlind,
		reachedPhase: "preflop",
		playerOrder:  order,
		players:      playersMap,
	}
}

func (g *Game) recordContribution(playerID string, amount int) {
	if g.currentHand == nil || amount <= 0 {
		return
	}
	if rec, ok := g.currentHand.players[playerID]; ok {
		rec.InvestedChips += amount
	}
}

func (g *Game) recordAction(playerID string, phase Phase, action Action, contributed, toCall, potBefore int, isAggressive bool) {
	if g.currentHand == nil {
		return
	}
	pKey := phaseKey(phase)
	aKey := actionKey(action)
	if pKey == "" || aKey == "" {
		return
	}

	g.currentHand.actions = append(g.currentHand.actions, RecordedAction{
		PlayerID:     playerID,
		Seq:          len(g.currentHand.actions) + 1,
		Phase:        pKey,
		Action:       aKey,
		Amount:       contributed,
		ToCall:       toCall,
		FacingBet:    toCall > 0,
		IsAggressive: isAggressive,
		PotBefore:    potBefore,
	})

	rec, ok := g.currentHand.players[playerID]
	if !ok {
		return
	}

	if phase == PhasePreFlop {
		if action == ActionCall || action == ActionRaise || action == ActionAllIn {
			rec.VPIP = true
		}
		if isAggressive {
			rec.PFR = true
		}
	}

	if action == ActionFold {
		rec.FoldedPhase = pKey
	}
}

func (g *Game) recordPhaseTransition(next Phase) {
	if g.currentHand == nil {
		return
	}
	if key := phaseKey(next); key != "" {
		g.currentHand.reachedPhase = key
	}

	for _, p := range g.Players {
		if p.Folded {
			continue
		}
		rec, ok := g.currentHand.players[p.ID]
		if !ok {
			continue
		}
		switch next {
		case PhaseFlop:
			rec.SawFlop = true
		case PhaseTurn:
			rec.SawTurn = true
		case PhaseRiver:
			rec.SawRiver = true
		}
	}
}

func (g *Game) recordPassiveFold(playerID string) {
	if g.currentHand == nil {
		return
	}
	rec, ok := g.currentHand.players[playerID]
	if !ok {
		return
	}
	if rec.FoldedPhase == "" {
		rec.FoldedPhase = phaseKey(g.Phase)
	}
}

func (g *Game) boardStrings() []string {
	board := make([]string, len(g.Board))
	for i, c := range g.Board {
		board[i] = c.String()
	}
	return board
}

func (g *Game) buildCompletedHand(potTotal int) *CompletedHand {
	ht := g.currentHand
	players := make([]HandPlayerRecord, 0, len(ht.playerOrder))
	for _, pID := range ht.playerOrder {
		if rec, ok := ht.players[pID]; ok {
			players = append(players, *rec)
		}
	}
	actions := make([]RecordedAction, len(ht.actions))
	copy(actions, ht.actions)

	return &CompletedHand{
		HandNum:      ht.handNum,
		SmallBlind:   ht.smallBlind,
		BigBlind:     ht.bigBlind,
		PotTotal:     potTotal,
		Board:        g.boardStrings(),
		ReachedPhase: ht.reachedPhase,
		PlayedAt:     time.Now().UTC(),
		Players:      players,
		Actions:      actions,
	}
}

func (g *Game) finalizeHandFoldOut(winner *Player, rawPot int) {
	if g.currentHand == nil || winner == nil {
		return
	}
	ht := g.currentHand

	maxOtherInvested := 0
	for pID, rec := range ht.players {
		if pID != winner.ID && rec.InvestedChips > maxOtherInvested {
			maxOtherInvested = rec.InvestedChips
		}
	}

	uncalled := 0
	if winnerRec, ok := ht.players[winner.ID]; ok {
		if winnerRec.InvestedChips > maxOtherInvested {
			uncalled = winnerRec.InvestedChips - maxOtherInvested
		}
		winnerRec.InvestedChips -= uncalled
		if winnerRec.InvestedChips < 0 {
			winnerRec.InvestedChips = 0
		}
		won := rawPot - uncalled
		if won < 0 {
			won = 0
		}
		winnerRec.WonChips = won
	}

	potTotal := rawPot - uncalled
	if potTotal < 0 {
		potTotal = 0
	}

	for _, rec := range ht.players {
		rec.NetChips = rec.WonChips - rec.InvestedChips
		if ht.bigBlind > 0 {
			rec.NetBB = float64(rec.NetChips) / float64(ht.bigBlind)
		}
		rec.WonHand = rec.NetChips > 0
	}

	g.lastCompletedHand = g.buildCompletedHand(potTotal)
	g.currentHand = nil
}

func (g *Game) finalizeHandShowdown(active []*Player, winnings map[string]int, uncalledReturned map[string]int, playerHands map[string]hand.Result) {
	if g.currentHand == nil {
		return
	}
	ht := g.currentHand

	for _, p := range active {
		if rec, ok := ht.players[p.ID]; ok {
			rec.WentToShowdown = true
		}
	}

	potTotal := 0
	for pID, rec := range ht.players {
		uncalled := uncalledReturned[pID]
		rec.InvestedChips -= uncalled
		if rec.InvestedChips < 0 {
			rec.InvestedChips = 0
		}
		won := winnings[pID] - uncalled
		if won < 0 {
			won = 0
		}
		rec.WonChips = won
		rec.NetChips = won - rec.InvestedChips
		if ht.bigBlind > 0 {
			rec.NetBB = float64(rec.NetChips) / float64(ht.bigBlind)
		}
		rec.WonHand = rec.NetChips > 0
		rec.WonAtShowdown = rec.WentToShowdown && rec.NetChips > 0
		if h, ok := playerHands[pID]; ok && len(h.Cards) > 0 {
			rec.HandRank = h.Description()
		}
		potTotal += rec.InvestedChips
	}

	g.lastCompletedHand = g.buildCompletedHand(potTotal)
	g.currentHand = nil
}

func (g *Game) ConsumeCompletedHand() *CompletedHand {
	h := g.lastCompletedHand
	g.lastCompletedHand = nil
	return h
}
