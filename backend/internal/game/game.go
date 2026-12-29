package game

import (
	"errors"
	"fmt"
	"log/slog"
	"lil-poker/internal/card"
	"lil-poker/internal/deck"
	"lil-poker/internal/hand"
	"math/rand"
	"sort"
	"strings"
	"time"
)

type Phase int

const (
	PhaseWaiting Phase = iota
	PhasePreFlop
	PhaseFlop
	PhaseTurn
	PhaseRiver
	PhaseShowdown
)

func (p Phase) String() string {
	return [...]string{"Waiting", "Pre-Flop", "Flop", "Turn", "River", "Showdown"}[p]
}

type Action int

const (
	ActionFold Action = iota
	ActionCheck
	ActionCall
	ActionRaise
	ActionAllIn
)

type Player struct {
	ID               string
	Name             string
	Chips            int
	Hole             []card.Card
	Bet              int
	TotalContributed int
	Folded           bool
	AllIn            bool
	Acted            bool
	HandStrength     string
	TimeoutCount     int
	SittingOut       bool
	Seat             int
	Reaction         string
	HandsPlayed      int
	HandsVPIP        int
	BiggestPotWon    int
	IsVPIPThisHand   bool
	RebuysRemaining  int
	ExposedCards     bool
}

func (p *Player) String() string {
	return fmt.Sprintf("%s (chips: %d, bet: %d, seat: %d)", p.Name, p.Chips, p.Bet, p.Seat)
}

type Game struct {
	Players             []*Player
	Board               []card.Card
	Deck                *deck.Deck
	Phase               Phase
	Pot                 int
	CurrentBet          int
	ActiveIdx           int
	ActivePlayerID      string
	DealerIdx           int
	SmallBlind          int
	BigBlind            int
	LastWinners         []Winner
	HandCount           int
	NextRaiseTime       time.Time
	BlindEscalationMins int
	SmallBlindIdx       int
	BigBlindIdx         int
	LastRaiseSize       int
	MaxRebuys           int
	MaxPlayers          int
	Ante                int
	AnteMode            string
	DeadPot             int
	RunItTwiceEnabled   bool
	RunItTwicePending   bool
	RunItTwiceActive    bool
	RunItTwiceEligible  []string
	RunItTwiceVotes     map[string]bool
	SecondBoard         []card.Card
	RabbitBoard         []card.Card
	CanRabbitHunt       bool
	EliminatedOrder     []string
	currentHand         *handTracker
	lastCompletedHand   *CompletedHand
}

func NewGame(smallBlind, bigBlind int) *Game {
	return &Game{
		SmallBlind:    smallBlind,
		BigBlind:      bigBlind,
		Phase:         PhaseWaiting,
		SmallBlindIdx: -1,
		BigBlindIdx:   -1,
		LastRaiseSize: bigBlind,
		MaxPlayers:    8,
		AnteMode:      "none",
	}
}

func (g *Game) Reset(smallBlind, bigBlind int) {
	g.SmallBlind = smallBlind
	g.BigBlind = bigBlind
	g.Phase = PhaseWaiting
	g.Board = make([]card.Card, 0)
	g.Pot = 0
	g.CurrentBet = 0
	g.ActiveIdx = -1
	g.ActivePlayerID = ""
	g.LastWinners = nil
	g.HandCount = 0
	g.NextRaiseTime = time.Time{}
	g.SmallBlindIdx = -1
	g.BigBlindIdx = -1
	g.LastRaiseSize = bigBlind
	g.DeadPot = 0
	g.RunItTwicePending = false
	g.RunItTwiceActive = false
	g.RunItTwiceEligible = nil
	g.RunItTwiceVotes = nil
	g.SecondBoard = nil
	g.RabbitBoard = nil
	g.CanRabbitHunt = false
	g.EliminatedOrder = nil
	g.currentHand = nil
	g.lastCompletedHand = nil
	for _, p := range g.Players {
		p.Hole = make([]card.Card, 0)
		p.Bet = 0
		p.TotalContributed = 0
		p.Folded = false
		p.AllIn = false
		p.Acted = false
		p.HandStrength = ""
		p.Reaction = ""
		p.ExposedCards = false
	}
}

func (g *Game) AddPlayer(id, name string, chips int, seat int) error {
	maxSeats := g.MaxPlayers
	if maxSeats < 2 || maxSeats > 8 {
		maxSeats = 8
	}
	if len(g.Players) >= maxSeats {
		return fmt.Errorf("table full (max %d players)", maxSeats)
	}
	if g.Phase != PhaseWaiting {
		return errors.New("the game is already underway")
	}
	if chips <= 0 {
		return errors.New("you have no chips — please rebuy before joining")
	}
	if seat >= maxSeats {
		return fmt.Errorf("seat %d is out of range (max %d seats)", seat, maxSeats)
	}
	for _, p := range g.Players {
		if p.ID == id {
			return errors.New("you are already seated at this table")
		}
		if strings.EqualFold(p.Name, name) {
			return fmt.Errorf("player name '%s' is already taken", name)
		}
		if p.Seat == seat && seat >= 0 && seat < maxSeats {
			return fmt.Errorf("seat %d is already occupied", seat)
		}
	}
	if seat < 0 || seat >= maxSeats {
		occupied := make(map[int]bool)
		for _, p := range g.Players {
			occupied[p.Seat] = true
		}
		seat = -1
		for i := 0; i < maxSeats; i++ {
			if !occupied[i] {
				seat = i
				break
			}
		}
		if seat == -1 {
			return errors.New("no seats available")
		}
	}
	var dealerID string
	if g.DealerIdx >= 0 && g.DealerIdx < len(g.Players) {
		dealerID = g.Players[g.DealerIdx].ID
	}
	g.Players = append(g.Players, &Player{
		ID:              id,
		Name:            name,
		Chips:           chips,
		Seat:            seat,
		RebuysRemaining: g.MaxRebuys,
	})
	sort.Slice(g.Players, func(i, j int) bool {
		return g.Players[i].Seat < g.Players[j].Seat
	})
	if dealerID != "" {
		for i, p := range g.Players {
			if p.ID == dealerID {
				g.DealerIdx = i
				break
			}
		}
	}
	return nil
}

func (g *Game) NextBlindLevel() (nextSB, nextBB int) {
	newSB := g.SmallBlind * 2
	newBB := g.BigBlind * 2
	maxStack := 0
	for _, p := range g.Players {
		if !p.SittingOut && p.Chips > maxStack {
			maxStack = p.Chips
		}
	}
	if maxStack > 0 && newBB > maxStack/4 {

		return g.SmallBlind, g.BigBlind
	}
	return newSB, newBB
}

func (g *Game) Start() error {
	activeCount := 0
	for _, p := range g.Players {
		if p.Chips > 0 && !p.SittingOut {
			activeCount++
		}
	}
	if activeCount < 2 {
		return errors.New("requires at least 2 players (not sitting out) with chips to start a deal")
	}

	if g.BlindEscalationMins > 0 {
		if g.NextRaiseTime.IsZero() {
			g.NextRaiseTime = time.Now().Add(time.Duration(g.BlindEscalationMins) * time.Minute)
		} else if time.Now().After(g.NextRaiseTime) {
			oldBB := g.BigBlind
			g.SmallBlind, g.BigBlind = g.NextBlindLevel()
			if g.AnteMode == "bba" {
				g.Ante = g.BigBlind
			} else if g.AnteMode == "classic" && g.Ante > 0 && oldBB > 0 && g.BigBlind > oldBB {
				g.Ante = g.Ante * g.BigBlind / oldBB
			}
			g.NextRaiseTime = time.Now().Add(time.Duration(g.BlindEscalationMins) * time.Minute)
		}
	} else {
		g.NextRaiseTime = time.Time{}
	}

	g.HandCount++

	g.Deck = deck.New()

	g.Board = make([]card.Card, 0)
	g.SecondBoard = nil
	g.Pot = 0
	g.DeadPot = 0
	g.CurrentBet = 0
	g.LastWinners = nil
	g.RunItTwicePending = false
	g.RunItTwiceActive = false
	g.RunItTwiceEligible = nil
	g.RunItTwiceVotes = nil
	g.RabbitBoard = nil
	g.CanRabbitHunt = false

	for _, p := range g.Players {
		p.Hole = make([]card.Card, 0, 2)
		p.Bet = 0
		p.TotalContributed = 0
		p.AllIn = false
		p.Acted = false
		p.HandStrength = ""
		p.TimeoutCount = 0
		p.IsVPIPThisHand = false
		p.ExposedCards = false
		if p.Chips <= 0 || p.SittingOut {
			p.Folded = true
		} else {
			p.Folded = false
			p.HandsPlayed++
		}
	}

	for _, p := range g.Players {
		if !p.Folded {
			cards := g.Deck.Deal(2)
			p.Hole = append([]card.Card(nil), cards...)
		}
	}

	if g.HandCount == 1 {
		g.DealerIdx = rand.Intn(len(g.Players)) - 1
		if g.DealerIdx < 0 {
			g.DealerIdx = len(g.Players) - 1
		}
	}

	dealerIdx := g.nextActivePlayerIdx(g.DealerIdx)
	if dealerIdx < 0 {
		return errors.New("no active players found for dealer assignment")
	}
	g.DealerIdx = dealerIdx

	var sbIdx, bbIdx int
	if activeCount == 2 {
		sbIdx = g.DealerIdx
		bbIdx = g.nextActivePlayerIdx(g.DealerIdx)
	} else {
		sbIdx = g.nextActivePlayerIdx(g.DealerIdx)
		if sbIdx < 0 {
			return errors.New("no active player for small blind")
		}
		bbIdx = g.nextActivePlayerIdx(sbIdx)
		if bbIdx < 0 {
			return errors.New("no active player for big blind")
		}
	}

	g.SmallBlindIdx = sbIdx
	g.BigBlindIdx = bbIdx
	g.LastRaiseSize = g.BigBlind
	g.startHandTracker()

	if g.AnteMode == "classic" && g.Ante > 0 {
		for _, p := range g.Players {
			if !p.Folded {
				g.postAnte(p, g.Ante)
			}
		}
	}

	g.postBlind(g.Players[sbIdx], g.SmallBlind)
	g.postBlind(g.Players[bbIdx], g.BigBlind)

	if g.AnteMode == "bba" {
		anteAmt := g.Ante
		if anteAmt <= 0 {
			anteAmt = g.BigBlind
		}
		g.postAnte(g.Players[bbIdx], anteAmt)
	}

	g.CurrentBet = g.BigBlind
	g.Phase = PhasePreFlop

	actorsCount := 0
	for _, p := range g.Players {
		if !p.Folded && !p.AllIn {
			actorsCount++
		}
	}

	if actorsCount <= 1 {
		g.runOutOrOfferRIT()
	} else {
		g.ActiveIdx = (bbIdx + 1) % len(g.Players)
		for g.Players[g.ActiveIdx].Folded || g.Players[g.ActiveIdx].AllIn {
			g.ActiveIdx = (g.ActiveIdx + 1) % len(g.Players)
		}
		g.ActivePlayerID = g.Players[g.ActiveIdx].ID
	}

	return nil
}

func (g *Game) playerContribute(p *Player, amount int) {
	if amount > p.Chips {
		amount = p.Chips
	}
	p.Chips -= amount
	p.Bet += amount
	p.TotalContributed += amount
	g.Pot += amount
	g.recordContribution(p.ID, amount)
	if p.Chips == 0 {
		p.AllIn = true
	}
}

func (g *Game) nextActivePlayerIdx(startIdx int) int {
	if len(g.Players) == 0 {
		return -1
	}
	idx := (startIdx + 1) % len(g.Players)
	for i := 0; i < len(g.Players); i++ {
		if !g.Players[idx].Folded {
			return idx
		}
		idx = (idx + 1) % len(g.Players)
	}
	return -1
}

func (g *Game) postBlind(p *Player, amount int) {
	g.playerContribute(p, amount)
}

func (g *Game) postAnte(p *Player, amount int) {
	if amount <= 0 || p.Chips <= 0 {
		return
	}
	if amount > p.Chips {
		amount = p.Chips
	}
	p.Chips -= amount
	g.DeadPot += amount
	g.Pot += amount
	g.recordContribution(p.ID, amount)
	if p.Chips == 0 {
		p.AllIn = true
	}
}

func (g *Game) Act(playerID string, action Action, amount int) error {
	if g.RunItTwicePending {
		return errors.New("waiting for Run It Twice decision")
	}
	if g.Phase == PhaseShowdown || g.Phase == PhaseWaiting {
		return errors.New("game is not in active phase")
	}

	player := g.Players[g.ActiveIdx]

	if player.ID != playerID {
		return fmt.Errorf("not your turn, it's %s turn", player.Name)
	}

	player.TimeoutCount = 0

	if player.Folded || player.AllIn {
		return errors.New("player cannot act")
	}

	if player.Chips <= 0 {
		return errors.New("player has no chips and cannot act")
	}

	phase := g.Phase
	toCall := g.CurrentBet - player.Bet
	betBefore := g.CurrentBet
	potBefore := g.Pot
	chipsBefore := player.Chips

	switch action {

	case ActionFold:
		player.Folded = true

	case ActionCheck:
		if player.Bet != g.CurrentBet {
			return fmt.Errorf("cannot check, need to call %d", g.CurrentBet-player.Bet)
		}

	case ActionCall:
		toCall := g.CurrentBet - player.Bet
		if toCall <= 0 {
			return errors.New("nothing to call, use check")
		}
		g.playerContribute(player, toCall)

	case ActionRaise:
		if player.Acted {
			return errors.New("cannot re-raise after an incomplete all-in")
		}
		minRaise := g.CurrentBet + g.LastRaiseSize
		if amount < minRaise {
			if amount-player.Bet != player.Chips {
				return fmt.Errorf("raise must be to at least %d", minRaise)
			}
		}

		diff := amount - player.Bet
		if diff <= 0 {
			return errors.New("raise amount must exceed current bet")
		}
		if diff > player.Chips {
			return errors.New("not enough chips")
		}

		g.playerContribute(player, diff)
		if player.Bet > g.CurrentBet {
			raiseSize := player.Bet - g.CurrentBet
			g.CurrentBet = player.Bet
			if raiseSize >= g.LastRaiseSize {
				g.LastRaiseSize = raiseSize
				g.resetOtherPlayersActed(player)
			}
		}

	case ActionAllIn:
		if player.Acted && player.Bet+player.Chips > g.CurrentBet {
			return errors.New("cannot re-raise after an incomplete all-in")
		}
		g.playerContribute(player, player.Chips)

		if player.Bet > g.CurrentBet {
			raiseSize := player.Bet - g.CurrentBet
			g.CurrentBet = player.Bet
			if raiseSize >= g.LastRaiseSize {
				g.LastRaiseSize = raiseSize
				g.resetOtherPlayersActed(player)
			}
		}
	}

	switch action {
	case ActionCall, ActionRaise, ActionAllIn:
		if phase == PhasePreFlop {
			if !player.IsVPIPThisHand {
				player.IsVPIPThisHand = true
				player.HandsVPIP++
			}
		}
	}

	contributed := chipsBefore - player.Chips
	isAggressive := (action == ActionRaise && player.Bet > betBefore) || (action == ActionAllIn && player.Bet > betBefore)
	g.recordAction(player.ID, phase, action, contributed, toCall, potBefore, isAggressive)

	player.Acted = true

	if g.countNonFolded() == 1 {
		g.Showdown()
		return nil
	}

	if g.isRoundOver() {
		actorsCount := 0
		for _, p := range g.Players {
			if !p.Folded && !p.AllIn {
				actorsCount++
			}
		}
		if actorsCount <= 1 && g.Phase != PhaseRiver && len(g.Board) < 5 && g.countNonFolded() >= 2 {
			g.captureAllInEVSnapshot()
			if g.RunItTwiceEnabled {
				g.runOutOrOfferRIT()
				return nil
			}
		}
		g.advancePhase()
		actorsCount = 0
		for _, p := range g.Players {
			if !p.Folded && !p.AllIn {
				actorsCount++
			}
		}
		if actorsCount <= 1 {
			for g.Phase != PhaseWaiting {
				g.advancePhase()
			}
		}
		return nil
	}

	g.nextActivePlayer()
	g.ActivePlayerID = g.Players[g.ActiveIdx].ID
	return nil
}

func (g *Game) isRoundOver() bool {
	for _, p := range g.Players {
		if !p.Folded && !p.AllIn {
			if !p.Acted || p.Bet < g.CurrentBet {
				return false
			}
		}
	}
	return true
}

func (g *Game) resetOtherPlayersActed(activePlayer *Player) {
	for _, p := range g.Players {
		if p != activePlayer && !p.Folded && !p.AllIn {
			p.Acted = false
		}
	}
}

func (g *Game) countNonFolded() int {
	n := 0
	for _, p := range g.Players {
		if !p.Folded {
			n++
		}
	}
	return n
}

func (g *Game) nextPhase() {
	for _, p := range g.Players {
		p.Bet = 0
		p.Acted = false
	}
	g.CurrentBet = 0
	g.LastRaiseSize = g.BigBlind

	g.ActiveIdx = (g.DealerIdx + 1) % len(g.Players)
	g.skipFolded()
	if g.Phase != PhaseWaiting && len(g.Players) > 0 {
		g.ActivePlayerID = g.Players[g.ActiveIdx].ID
	}

	switch g.Phase {
	case PhasePreFlop:
		g.Phase = PhaseFlop
		g.recordPhaseTransition(g.Phase)

	case PhaseFlop:
		g.Phase = PhaseTurn
		g.recordPhaseTransition(g.Phase)

	case PhaseTurn:
		g.Phase = PhaseRiver
		g.recordPhaseTransition(g.Phase)

	case PhaseRiver:
		g.Phase = PhaseShowdown
		g.recordPhaseTransition(g.Phase)
		g.Showdown()
	default:
		return
	}
}

func (g *Game) dealBoard() {
	switch g.Phase {
	case PhaseWaiting, PhaseShowdown:

	case PhasePreFlop:

	case PhaseFlop:
		g.Board = append(g.Board, g.Deck.Deal(3)...)

	case PhaseTurn:
		g.Board = append(g.Board, g.Deck.Deal(1)...)

	case PhaseRiver:
		g.Board = append(g.Board, g.Deck.Deal(1)...)
	default:
		return
	}
}

func (g *Game) advancePhase() {
	g.nextPhase()
	g.dealBoard()
}

func (g *Game) nextActivePlayer() {
	g.ActiveIdx = (g.ActiveIdx + 1) % len(g.Players)
	g.skipFolded()
}

func (g *Game) skipFolded() {
	hasActors := false
	for _, p := range g.Players {
		if !p.Folded && !p.AllIn {
			hasActors = true
			break
		}
	}
	if !hasActors {
		return
	}

	for g.Players[g.ActiveIdx].Folded || g.Players[g.ActiveIdx].AllIn {
		g.ActiveIdx = (g.ActiveIdx + 1) % len(g.Players)
	}
}

func compareTieBreak(a, b []int) int {
	for i := 0; i < len(a) && i < len(b); i++ {
		if a[i] > b[i] {
			return 1
		}
		if a[i] < b[i] {
			return -1
		}
	}
	return 0
}

type evaluated struct {
	player *Player
	result hand.Result
}

type SubPot struct {
	Amount       int      `json:"amount"`
	Contributors []string `json:"contributors"`
}

func (g *Game) CalculateCurrentSubPots() []SubPot {
	if g.Phase == PhaseWaiting || g.Phase == PhaseShowdown {
		return nil
	}

	type tempPlayer struct {
		name             string
		totalContributed int
		folded           bool
	}

	var temps []tempPlayer
	for _, p := range g.Players {
		if p.TotalContributed > 0 {
			temps = append(temps, tempPlayer{
				name:             p.Name,
				totalContributed: p.TotalContributed,
				folded:           p.Folded,
			})
		}
	}

	var subPots []SubPot
	for {
		minBet := 0
		for _, tp := range temps {
			if !tp.folded && tp.totalContributed > 0 {
				if minBet == 0 || tp.totalContributed < minBet {
					minBet = tp.totalContributed
				}
			}
		}

		if minBet == 0 {
			break
		}

		subPotAmt := 0
		var contributors []string
		for i := range temps {
			tp := &temps[i]
			if tp.totalContributed > 0 {
				take := minBet
				if tp.totalContributed < take {
					take = tp.totalContributed
				}
				subPotAmt += take
				tp.totalContributed -= take

				if !tp.folded {
					contributors = append(contributors, tp.name)
				}
			}
		}

		if subPotAmt > 0 && len(contributors) > 0 {
			subPots = append(subPots, SubPot{
				Amount:       subPotAmt,
				Contributors: contributors,
			})
		}
	}

	if g.DeadPot > 0 {
		if len(subPots) > 0 {
			subPots[0].Amount += g.DeadPot
		} else {
			var names []string
			for _, p := range g.Players {
				if !p.Folded {
					names = append(names, p.Name)
				}
			}
			if len(names) > 0 {
				subPots = append(subPots, SubPot{
					Amount:       g.DeadPot,
					Contributors: names,
				})
			}
		}
	}

	return subPots
}

func (g *Game) getNextSubPot() (int, []*Player) {
	minBet := 0
	for _, p := range g.Players {
		if !p.Folded && p.TotalContributed > 0 {
			if minBet == 0 || p.TotalContributed < minBet {
				minBet = p.TotalContributed
			}
		}
	}

	if minBet == 0 {
		return 0, nil
	}

	subPot := 0
	var contributors []*Player
	for _, p := range g.Players {
		if p.TotalContributed > 0 {
			take := minBet
			if p.TotalContributed < take {
				take = p.TotalContributed
			}
			subPot += take
			p.TotalContributed -= take

			if !p.Folded {
				contributors = append(contributors, p)
			}
		}
	}
	return subPot, contributors
}

func (g *Game) evaluateHands(contributors []*Player, playerHands map[string]hand.Result) []evaluated {
	var evals []evaluated
	for _, p := range contributors {
		all := append(p.Hole, g.Board...)
		r := hand.Evaluate(all)
		evals = append(evals, evaluated{p, r})
		playerHands[p.ID] = r
	}
	return evals
}

func findWinners(evals []evaluated) []*Player {
	if len(evals) == 0 {
		return nil
	}
	best := evals[0].result
	for _, e := range evals[1:] {
		if e.result.Rank > best.Rank {
			best = e.result
		} else if e.result.Rank == best.Rank && compareTieBreak(e.result.TieBreak, best.TieBreak) > 0 {
			best = e.result
		}
	}

	var subWinners []*Player
	for _, e := range evals {
		if e.result.Rank == best.Rank && compareTieBreak(e.result.TieBreak, best.TieBreak) == 0 {
			subWinners = append(subWinners, e.player)
		}
	}
	return subWinners
}

func (g *Game) evaluateHandsOnBoard(contributors []*Player, board []card.Card, playerHands map[string]hand.Result) []evaluated {
	var evals []evaluated
	for _, p := range contributors {
		all := make([]card.Card, 0, len(p.Hole)+len(board))
		all = append(all, p.Hole...)
		all = append(all, board...)
		r := hand.Evaluate(all)
		evals = append(evals, evaluated{p, r})
		playerHands[p.ID] = r
	}
	return evals
}

func (g *Game) distributePotWithRemainder(pot int, subWinners []*Player, winnings map[string]int) {
	if pot <= 0 || len(subWinners) == 0 {
		return
	}
	share := pot / len(subWinners)
	remainder := pot % len(subWinners)
	for _, w := range subWinners {
		winnings[w.ID] += share
	}
	if remainder > 0 && len(g.Players) > 0 {
		start := (g.DealerIdx + 1) % len(g.Players)
		if start < 0 {
			start = 0
		}
		for offset := 0; offset < len(g.Players) && remainder > 0; offset++ {
			p := g.Players[(start+offset)%len(g.Players)]
			if _, ok := findPlayerInSlice(subWinners, p.ID); ok {
				winnings[p.ID]++
				remainder--
			}
		}
	}
}

func (g *Game) runOutOrOfferRIT() {
	var nonFolded []string
	for _, p := range g.Players {
		if !p.Folded {
			nonFolded = append(nonFolded, p.ID)
		}
	}
	if len(nonFolded) <= 1 {
		g.Showdown()
		return
	}
	if len(g.Board) < 5 {
		g.captureAllInEVSnapshot()
	}
	if g.RunItTwiceEnabled && len(g.Board) < 5 && g.Deck != nil && g.Deck.Remaining() >= 2*(5-len(g.Board)) {
		for _, p := range g.Players {
			p.Bet = 0
			p.Acted = false
		}
		g.CurrentBet = 0
		g.ActiveIdx = -1
		g.ActivePlayerID = ""
		g.RunItTwicePending = true
		g.RunItTwiceEligible = nonFolded
		g.RunItTwiceVotes = make(map[string]bool, len(nonFolded))
		return
	}
	for g.Phase != PhaseWaiting {
		g.advancePhase()
	}
}

func (g *Game) VoteRunItTwice(playerID string, agree bool) (bool, error) {
	if !g.RunItTwicePending {
		return false, errors.New("no Run It Twice vote is pending")
	}
	eligible := false
	for _, id := range g.RunItTwiceEligible {
		if id == playerID {
			eligible = true
			break
		}
	}
	if !eligible {
		return false, errors.New("player is not eligible to vote on Run It Twice")
	}
	if g.RunItTwiceVotes == nil {
		g.RunItTwiceVotes = make(map[string]bool, len(g.RunItTwiceEligible))
	}
	g.RunItTwiceVotes[playerID] = agree
	if !agree {
		g.ResolveRunItTwice(false)
		return true, nil
	}
	for _, id := range g.RunItTwiceEligible {
		if !g.RunItTwiceVotes[id] {
			return false, nil
		}
	}
	g.ResolveRunItTwice(true)
	return true, nil
}

func (g *Game) ResolveRunItTwice(twice bool) {
	if !g.RunItTwicePending {
		return
	}
	g.RunItTwicePending = false
	g.RunItTwiceEligible = nil
	g.RunItTwiceVotes = nil

	if !twice {
		for g.Phase != PhaseWaiting {
			g.advancePhase()
		}
		return
	}

	prefix := append([]card.Card(nil), g.Board...)
	needed := 5 - len(prefix)
	board1 := make([]card.Card, 0, 5)
	board1 = append(board1, prefix...)
	board1 = append(board1, g.Deck.Deal(needed)...)
	board2 := make([]card.Card, 0, 5)
	board2 = append(board2, prefix...)
	board2 = append(board2, g.Deck.Deal(needed)...)

	g.Board = board1
	g.SecondBoard = board2
	g.RunItTwiceActive = true
	g.Phase = PhaseWaiting

	if len(prefix) < 3 {
		g.recordPhaseTransition(PhaseFlop)
	}
	if len(prefix) < 4 {
		g.recordPhaseTransition(PhaseTurn)
	}
	if len(prefix) < 5 {
		g.recordPhaseTransition(PhaseRiver)
	}
	g.recordPhaseTransition(PhaseShowdown)

	var active []*Player
	for _, p := range g.Players {
		if !p.Folded {
			active = append(active, p)
		}
	}

	winnings := make(map[string]int)
	uncalledReturned := make(map[string]int)
	board1Winnings := make(map[string]int)
	board2Winnings := make(map[string]int)
	board1Hands := make(map[string]hand.Result)
	board2Hands := make(map[string]hand.Result)

	deadPot := g.DeadPot
	g.DeadPot = 0
	attachedDead := false

	for {
		subPot, contributors := g.getNextSubPot()
		if subPot == 0 || len(contributors) == 0 {
			break
		}
		if !attachedDead && deadPot > 0 {
			subPot += deadPot
			attachedDead = true
		}
		if len(contributors) == 1 {
			id := contributors[0].ID
			uncalledReturned[id] += subPot
			winnings[id] += subPot
			continue
		}
		run1Pot := (subPot + 1) / 2
		run2Pot := subPot / 2

		evals1 := g.evaluateHandsOnBoard(contributors, board1, board1Hands)
		winners1 := findWinners(evals1)
		g.distributePotWithRemainder(run1Pot, winners1, board1Winnings)
		g.distributePotWithRemainder(run1Pot, winners1, winnings)

		evals2 := g.evaluateHandsOnBoard(contributors, board2, board2Hands)
		winners2 := findWinners(evals2)
		g.distributePotWithRemainder(run2Pot, winners2, board2Winnings)
		g.distributePotWithRemainder(run2Pot, winners2, winnings)
	}

	if !attachedDead && deadPot > 0 && len(active) > 0 {
		run1Pot := (deadPot + 1) / 2
		run2Pot := deadPot / 2
		evals1 := g.evaluateHandsOnBoard(active, board1, board1Hands)
		winners1 := findWinners(evals1)
		g.distributePotWithRemainder(run1Pot, winners1, board1Winnings)
		g.distributePotWithRemainder(run1Pot, winners1, winnings)
		evals2 := g.evaluateHandsOnBoard(active, board2, board2Hands)
		winners2 := findWinners(evals2)
		g.distributePotWithRemainder(run2Pot, winners2, board2Winnings)
		g.distributePotWithRemainder(run2Pot, winners2, winnings)
	}

	var winners []Winner
	for _, p := range g.Players {
		total := winnings[p.ID]
		if total > 0 {
			p.Chips += total
			if total > p.BiggestPotWon {
				p.BiggestPotWon = total
			}
		}
		if amt1 := board1Winnings[p.ID]; amt1 > 0 {
			winners = append(winners, Winner{
				Player: p,
				Amount: amt1,
				Hand:   board1Hands[p.ID],
				Board:  1,
			})
		}
		if amt2 := board2Winnings[p.ID]; amt2 > 0 {
			winners = append(winners, Winner{
				Player: p,
				Amount: amt2,
				Hand:   board2Hands[p.ID],
				Board:  2,
			})
		}
	}

	g.Pot = 0
	for _, p := range g.Players {
		if p.Chips <= 0 {
			p.SittingOut = true
			g.recordElimination(p.ID)
		}
	}
	g.finalizeHandShowdown(active, winnings, uncalledReturned, board1Hands)
	g.LastWinners = winners
}

func (g *Game) Showdown() []Winner {
	g.Phase = PhaseWaiting

	var active []*Player
	for _, p := range g.Players {
		if !p.Folded {
			active = append(active, p)
		}
	}

	if len(active) == 1 {
		won := g.Pot
		active[0].Chips += won
		g.finalizeHandFoldOut(active[0], won)
		g.Pot = 0
		g.DeadPot = 0
		if g.Deck != nil && len(g.Board) < 5 {
			g.CanRabbitHunt = true
		}

		for _, p := range g.Players {
			if p.Chips <= 0 {
				p.SittingOut = true
				g.recordElimination(p.ID)
			}
		}

		if won > active[0].BiggestPotWon {
			active[0].BiggestPotWon = won
		}

		winners := []Winner{{Player: active[0], Amount: won}}
		g.LastWinners = winners
		return winners
	}

	winnings := make(map[string]int)
	uncalledReturned := make(map[string]int)
	playerHands := make(map[string]hand.Result)
	deadPot := g.DeadPot
	g.DeadPot = 0
	attachedDead := false

	for {
		subPot, contributors := g.getNextSubPot()
		if subPot == 0 || len(contributors) == 0 {
			break
		}
		if !attachedDead && deadPot > 0 {
			subPot += deadPot
			attachedDead = true
		}

		if len(contributors) == 1 {
			uncalledReturned[contributors[0].ID] += subPot
		}

		evals := g.evaluateHands(contributors, playerHands)
		subWinners := findWinners(evals)
		g.distributePotWithRemainder(subPot, subWinners, winnings)
	}

	if !attachedDead && deadPot > 0 && len(active) > 0 {
		evals := g.evaluateHands(active, playerHands)
		subWinners := findWinners(evals)
		g.distributePotWithRemainder(deadPot, subWinners, winnings)
	}

	var winners []Winner
	for _, p := range g.Players {
		amt := winnings[p.ID]
		if amt > 0 {
			p.Chips += amt
			h, ok := playerHands[p.ID]
			if !ok {
				all := append(p.Hole, g.Board...)
				h = hand.Evaluate(all)
			}
			if amt > p.BiggestPotWon {
				p.BiggestPotWon = amt
			}
			winners = append(winners, Winner{
				Player: p,
				Amount: amt,
				Hand:   h,
			})
		}
	}
	g.Pot = 0

	for _, p := range g.Players {
		if p.Chips <= 0 {
			p.SittingOut = true
			g.recordElimination(p.ID)
		}
	}

	g.finalizeHandShowdown(active, winnings, uncalledReturned, playerHands)
	g.LastWinners = winners
	return winners
}

func (g *Game) recordElimination(playerID string) {
	if playerID == "" {
		return
	}
	for _, id := range g.EliminatedOrder {
		if id == playerID {
			return
		}
	}
	g.EliminatedOrder = append(g.EliminatedOrder, playerID)
}

func (g *Game) ClearElimination(playerID string) {
	if playerID == "" || len(g.EliminatedOrder) == 0 {
		return
	}
	out := g.EliminatedOrder[:0]
	for _, id := range g.EliminatedOrder {
		if id != playerID {
			out = append(out, id)
		}
	}
	g.EliminatedOrder = out
}

func (g *Game) RabbitHunt() ([]card.Card, error) {
	if g.Phase != PhaseWaiting {
		return nil, errors.New("rabbit hunting is only available between hands")
	}
	if len(g.RabbitBoard) > 0 {
		cp := make([]card.Card, len(g.RabbitBoard))
		copy(cp, g.RabbitBoard)
		return cp, nil
	}
	if !g.CanRabbitHunt || g.Deck == nil || len(g.Board) >= 5 {
		return nil, errors.New("rabbit hunting is not available for this hand")
	}
	needed := 5 - len(g.Board)
	dealt := g.Deck.Deal(needed)
	g.RabbitBoard = append([]card.Card(nil), dealt...)
	g.CanRabbitHunt = false
	cp := make([]card.Card, len(g.RabbitBoard))
	copy(cp, g.RabbitBoard)
	return cp, nil
}

func (g *Game) Rematch(smallBlind, bigBlind, startingChips, maxRebuys int) {
	g.Reset(smallBlind, bigBlind)
	for _, p := range g.Players {
		p.Chips = startingChips
		p.SittingOut = false
		p.RebuysRemaining = maxRebuys
		p.HandsPlayed = 0
		p.HandsVPIP = 0
		p.BiggestPotWon = 0
		p.TimeoutCount = 0
	}
}

type Winner struct {
	Player *Player
	Hand   hand.Result
	Amount int
	Board  int
}

func (g *Game) Status() string {
	result := fmt.Sprintf("=== Phase: %s | Bank: %d ===\n", g.Phase, g.Pot)
	result += fmt.Sprintf("Board: %v\n", g.Board)
	result += "Players:\n"
	for i, p := range g.Players {
		marker := "  "
		if i == g.ActiveIdx && g.Phase != PhaseWaiting && g.Phase != PhaseShowdown {
			marker = "→ "
		}
		status := ""
		if p.Folded {
			status = " [FOLD]"
		} else if p.AllIn {
			status = " [ALL-IN]"
		}
		result += fmt.Sprintf("%s%s | Chips: %d | Bet: %d%s\n",
			marker, p.Name, p.Chips, p.Bet, status)
	}
	return result
}

func (g *Game) SitOut(playerID string) error {
	for i, p := range g.Players {
		if p.ID == playerID {
			if p.SittingOut {
				return nil
			}
			p.SittingOut = true
			p.TimeoutCount = 0
			if g.Phase != PhaseWaiting && g.Phase != PhaseShowdown {
				if g.ActiveIdx == i && !p.Folded && !p.AllIn {
					action := ActionFold
					if p.Bet == g.CurrentBet {
						action = ActionCheck
					}
					if actErr := g.Act(playerID, action, 0); actErr != nil {
						slog.Error("SitOut: Act failed", "playerID", playerID, "action", action, "err", actErr)
					}
				} else if !p.Folded && !p.AllIn {
					p.Folded = true
					g.recordPassiveFold(playerID)
					if g.countNonFolded() == 1 {
						g.Showdown()
					}
				}
			}
			return nil
		}
	}
	return errors.New("player not found")
}

func (g *Game) SitIn(playerID string) error {
	for _, p := range g.Players {
		if p.ID == playerID {
			p.SittingOut = false
			p.TimeoutCount = 0
			return nil
		}
	}
	return errors.New("player not found")
}

func (g *Game) RemovePlayer(playerID string) error {
	idx := -1
	for i, p := range g.Players {
		if p.ID == playerID {
			idx = i
			break
		}
	}
	if idx == -1 {
		return errors.New("player not found")
	}

	if g.Phase != PhaseWaiting && g.Phase != PhaseShowdown {
		p := g.Players[idx]
		if !p.Folded {
			if g.ActiveIdx == idx {
				action := ActionFold
				if p.Bet == g.CurrentBet {
					action = ActionCheck
				}
				_ = g.Act(playerID, action, 0)
			} else {
				p.Folded = true
				g.recordPassiveFold(playerID)
				if g.countNonFolded() == 1 {
					g.Showdown()
				}
			}
		}
	}

	activeID := g.ActivePlayerID
	var dealerID string
	if g.DealerIdx >= 0 && g.DealerIdx < len(g.Players) {
		dealerID = g.Players[g.DealerIdx].ID
	}

	g.Players = append(g.Players[:idx], g.Players[idx+1:]...)

	g.ActiveIdx = -1
	g.DealerIdx = -1
	for i, p := range g.Players {
		if p.ID == activeID {
			g.ActiveIdx = i
		}
		if p.ID == dealerID {
			g.DealerIdx = i
		}
	}

	if len(g.Players) == 0 {
		g.Phase = PhaseWaiting
		g.ActiveIdx = -1
		g.DealerIdx = -1
		g.ActivePlayerID = ""
	} else {
		if g.DealerIdx == -1 {
			g.DealerIdx = 0
		}
		if g.Phase != PhaseWaiting {
			if g.ActiveIdx == -1 {
				g.ActiveIdx = idx % len(g.Players)
				g.skipFolded()
			}
			if g.ActiveIdx >= 0 && g.ActiveIdx < len(g.Players) {
				g.ActivePlayerID = g.Players[g.ActiveIdx].ID
			}
		} else {
			g.ActiveIdx = -1
			g.ActivePlayerID = ""
		}
	}

	return nil
}

func findPlayerInSlice(players []*Player, playerID string) (*Player, bool) {
	for _, p := range players {
		if p.ID == playerID {
			return p, true
		}
	}
	return nil, false
}

func (g *Game) ExposeCards(playerID string, show bool) error {
	for _, p := range g.Players {
		if p.ID == playerID {
			if len(p.Hole) == 0 {
				return errors.New("no cards to show")
			}
			p.ExposedCards = show
			return nil
		}
	}
	return errors.New("player not found")
}
