package room

import (
	"sort"

	"lil-poker/internal/card"
	"lil-poker/internal/game"
	"lil-poker/internal/types"
)

type playerSnapshot struct {
	ID            string
	Name          string
	Chips         int
	Hole          []card.Card
	Bet           int
	Folded        bool
	AllIn         bool
	Acted         bool
	HandStrength  string
	SittingOut    bool
	Seat          int
	Reaction      string
	HandsPlayed   int
	HandsVPIP     int
	BiggestPotWon int
	IsSmallBlind  bool
	IsBigBlind    bool
	ExposedCards  bool
}

type gameSnapshot struct {
	Players             []playerSnapshot
	Board               []card.Card
	Phase               string
	Pot                 int
	CurrentBet          int
	ActiveIdx           int
	ActiveName          string
	ActivePlayerID      string
	DealerIdx           int
	SmallBlind          int
	BigBlind            int
	LastRaiseSize       int
	MinRaise            int
	LastWinners         []types.WinnerStatus
	ActionDeadline      int64
	HandCount           int
	ChatMessages        []types.ChatMessage
	NextSmallBlind      int
	NextBigBlind        int
	BlindsRaiseDeadline int64
	HandHistory         []types.HandHistoryEntry
	CreatorID           string
	SubPots             []types.SubPot
	MaxPlayers          int
	AutoDeal            bool
	AutoDealDeadline    int64
	HasPassword         bool
	RabbitBoard         []card.Card
	CanRabbitHunt       bool
	EliminatedOrder     []string
	Ante                int
	AnteMode            string
	RunItTwiceEnabled   bool
	RunItTwicePending   bool
	RunItTwiceActive    bool
	RunItTwiceEligible  []string
	RunItTwiceVotes     map[string]bool
	SecondBoard         []card.Card
}

func (sg *SafeGame) getSnapshot() gameSnapshot {
	sg.mu.RLock()
	defer sg.mu.RUnlock()

	g := sg.game

	players := make([]playerSnapshot, len(g.Players))
	for i, p := range g.Players {
		holeCopy := make([]card.Card, len(p.Hole))
		copy(holeCopy, p.Hole)
		players[i] = playerSnapshot{
			ID:            p.ID,
			Name:          p.Name,
			Chips:         p.Chips,
			Hole:          holeCopy,
			Bet:           p.Bet,
			Folded:        p.Folded,
			AllIn:         p.AllIn,
			Acted:         p.Acted,
			HandStrength:  p.HandStrength,
			SittingOut:    p.SittingOut,
			Seat:          p.Seat,
			Reaction:      p.Reaction,
			HandsPlayed:   p.HandsPlayed,
			HandsVPIP:     p.HandsVPIP,
			BiggestPotWon: p.BiggestPotWon,
			IsSmallBlind:  i == g.SmallBlindIdx,
			IsBigBlind:    i == g.BigBlindIdx,
			ExposedCards:  p.ExposedCards,
		}
	}

	boardCopy := make([]card.Card, len(g.Board))
	copy(boardCopy, g.Board)

	var rabbitCopy []card.Card
	if len(g.RabbitBoard) > 0 {
		rabbitCopy = make([]card.Card, len(g.RabbitBoard))
		copy(rabbitCopy, g.RabbitBoard)
	}

	var eliminatedCopy []string
	if len(g.EliminatedOrder) > 0 {
		eliminatedCopy = make([]string, len(g.EliminatedOrder))
		copy(eliminatedCopy, g.EliminatedOrder)
	}

	var activeName string
	if len(g.Players) > 0 && g.ActiveIdx >= 0 && g.ActiveIdx < len(g.Players) {
		activeName = g.Players[g.ActiveIdx].Name
	}

	var winners []types.WinnerStatus
	if len(g.LastWinners) > 0 {
		winners = make([]types.WinnerStatus, len(g.LastWinners))
		for i, w := range g.LastWinners {
			ws := types.WinnerStatus{
				PlayerID:   w.Player.ID,
				PlayerName: w.Player.Name,
				Amount:     w.Amount,
				Board:      w.Board,
			}
			if len(w.Hand.Cards) > 0 {
				ws.HandRank = w.Hand.Description()
				ws.HandCards = w.Hand.GetCombinationCards()
			}
			winners[i] = ws
		}
	}

	nextSB, nextBB := g.NextBlindLevel()

	chatCopy := make([]types.ChatMessage, len(sg.chatMessages))
	copy(chatCopy, sg.chatMessages)

	var blindsRaiseDeadline int64
	if !g.NextRaiseTime.IsZero() {
		blindsRaiseDeadline = g.NextRaiseTime.UnixMilli()
	}

	historyCopy := make([]types.HandHistoryEntry, len(sg.handHistory))
	copy(historyCopy, sg.handHistory)

	gSubPots := g.CalculateCurrentSubPots()
	subPots := make([]types.SubPot, len(gSubPots))
	for i, sp := range gSubPots {
		subPots[i] = types.SubPot{
			Amount:       sp.Amount,
			Contributors: sp.Contributors,
		}
	}

	lastRaiseSize := g.LastRaiseSize
	if lastRaiseSize <= 0 {
		lastRaiseSize = g.BigBlind
	}
	minRaise := g.CurrentBet + lastRaiseSize

	var secondBoardCopy []card.Card
	if len(g.SecondBoard) > 0 {
		secondBoardCopy = make([]card.Card, len(g.SecondBoard))
		copy(secondBoardCopy, g.SecondBoard)
	}

	var ritEligibleCopy []string
	if len(g.RunItTwiceEligible) > 0 {
		ritEligibleCopy = make([]string, len(g.RunItTwiceEligible))
		copy(ritEligibleCopy, g.RunItTwiceEligible)
	}

	var ritVotesCopy map[string]bool
	if len(g.RunItTwiceVotes) > 0 {
		ritVotesCopy = make(map[string]bool, len(g.RunItTwiceVotes))
		for k, v := range g.RunItTwiceVotes {
			ritVotesCopy[k] = v
		}
	}

	anteMode := g.AnteMode
	if anteMode == "" {
		anteMode = "none"
	}

	return gameSnapshot{
		Players:             players,
		Board:               boardCopy,
		Phase:               g.Phase.String(),
		Pot:                 g.Pot,
		CurrentBet:          g.CurrentBet,
		ActiveIdx:           g.ActiveIdx,
		ActiveName:          activeName,
		ActivePlayerID:      g.ActivePlayerID,
		DealerIdx:           g.DealerIdx,
		SmallBlind:          g.SmallBlind,
		BigBlind:            g.BigBlind,
		LastRaiseSize:       lastRaiseSize,
		MinRaise:            minRaise,
		LastWinners:         winners,
		ActionDeadline:      sg.actionDeadline.Load(),
		HandCount:           g.HandCount,
		ChatMessages:        chatCopy,
		NextSmallBlind:      nextSB,
		NextBigBlind:        nextBB,
		BlindsRaiseDeadline: blindsRaiseDeadline,
		HandHistory:         historyCopy,
		CreatorID:           sg.CreatorID,
		SubPots:             subPots,
		MaxPlayers:          sg.MaxPlayers,
		AutoDeal:            sg.autoDeal.Load(),
		AutoDealDeadline:    sg.autoDealDeadline.Load(),
		HasPassword:         sg.hasPassword.Load(),
		RabbitBoard:         rabbitCopy,
		CanRabbitHunt:       g.CanRabbitHunt,
		EliminatedOrder:     eliminatedCopy,
		Ante:                g.Ante,
		AnteMode:            anteMode,
		RunItTwiceEnabled:   g.RunItTwiceEnabled,
		RunItTwicePending:   g.RunItTwicePending,
		RunItTwiceActive:    g.RunItTwiceActive,
		RunItTwiceEligible:  ritEligibleCopy,
		RunItTwiceVotes:     ritVotesCopy,
		SecondBoard:         secondBoardCopy,
	}
}

func (snap gameSnapshot) toResponse(requestingPlayerID string, observerCount int, startingChips int) types.GameStateResponse {
	players := make([]types.PlayerStatus, len(snap.Players))
	for i, p := range snap.Players {
		ps := types.PlayerStatus{
			ID:            p.ID,
			Name:          p.Name,
			Chips:         p.Chips,
			Bet:           p.Bet,
			Folded:        p.Folded,
			AllIn:         p.AllIn,
			Acted:         p.Acted,
			SittingOut:    p.SittingOut,
			Seat:          p.Seat,
			Reaction:      p.Reaction,
			HandsPlayed:   p.HandsPlayed,
			HandsVPIP:     p.HandsVPIP,
			BiggestPotWon: p.BiggestPotWon,
			IsSmallBlind:  p.IsSmallBlind,
			IsBigBlind:    p.IsBigBlind,
			ExposedCards:  p.ExposedCards,
		}

		showCards := false
		if p.ExposedCards && (p.Folded || snap.Phase == "Waiting") {
			showCards = true
		} else if snap.Phase == "Waiting" {
			hasShowdown := false
			for _, w := range snap.LastWinners {
				if len(w.HandCards) > 0 {
					hasShowdown = true
					break
				}
			}

			if hasShowdown {
				if !p.Folded {
					showCards = true
				}
			} else {
				if requestingPlayerID == p.ID {
					showCards = true
				}
			}
		} else {
			if requestingPlayerID == p.ID {
				showCards = true
			}
		}

		if showCards && len(p.Hole) > 0 {
			ps.Hole = p.Hole
		}

		if (requestingPlayerID == p.ID || (p.ExposedCards && (p.Folded || snap.Phase == "Waiting"))) && len(p.Hole) > 0 {
			ps.CurrentHand = p.HandStrength
		}

		players[i] = ps
	}

	var tournamentResult *types.TournamentResult
	if startingChips > 0 && snap.HandCount > 0 && snap.Phase == "Waiting" && len(snap.Players) >= 2 {
		alive := make([]playerSnapshot, 0, len(snap.Players))
		byID := make(map[string]playerSnapshot, len(snap.Players))
		for _, p := range snap.Players {
			byID[p.ID] = p
			if p.Chips > 0 {
				alive = append(alive, p)
			}
		}
		if len(alive) <= 1 {
			standings := make([]types.TournamentStanding, 0, len(snap.Players))
			placed := make(map[string]bool, len(snap.Players))
			for _, p := range alive {
				placed[p.ID] = true
				standings = append(standings, types.TournamentStanding{
					Rank:          len(standings) + 1,
					PlayerID:      p.ID,
					PlayerName:    p.Name,
					Chips:         p.Chips,
					HandsPlayed:   p.HandsPlayed,
					HandsVPIP:     p.HandsVPIP,
					BiggestPotWon: p.BiggestPotWon,
					IsWinner:      true,
				})
			}
			for i := len(snap.EliminatedOrder) - 1; i >= 0; i-- {
				id := snap.EliminatedOrder[i]
				p, ok := byID[id]
				if !ok || placed[id] {
					continue
				}
				placed[id] = true
				standings = append(standings, types.TournamentStanding{
					Rank:          len(standings) + 1,
					PlayerID:      p.ID,
					PlayerName:    p.Name,
					Chips:         p.Chips,
					HandsPlayed:   p.HandsPlayed,
					HandsVPIP:     p.HandsVPIP,
					BiggestPotWon: p.BiggestPotWon,
					IsWinner:      false,
				})
			}
			var rest []playerSnapshot
			for _, p := range snap.Players {
				if !placed[p.ID] {
					rest = append(rest, p)
				}
			}
			sort.Slice(rest, func(i, j int) bool {
				if rest[i].BiggestPotWon != rest[j].BiggestPotWon {
					return rest[i].BiggestPotWon > rest[j].BiggestPotWon
				}
				return rest[i].Name < rest[j].Name
			})
			for _, p := range rest {
				standings = append(standings, types.TournamentStanding{
					Rank:          len(standings) + 1,
					PlayerID:      p.ID,
					PlayerName:    p.Name,
					Chips:         p.Chips,
					HandsPlayed:   p.HandsPlayed,
					HandsVPIP:     p.HandsVPIP,
					BiggestPotWon: p.BiggestPotWon,
					IsWinner:      false,
				})
			}
			tournamentResult = &types.TournamentResult{
				Finished:    true,
				HandsPlayed: snap.HandCount,
				Standings:   standings,
			}
		}
	}

	return types.GameStateResponse{
		Players:             players,
		Board:               snap.Board,
		Phase:               snap.Phase,
		Pot:                 snap.Pot,
		CurrentBet:          snap.CurrentBet,
		ActiveIdx:           snap.ActiveIdx,
		ActiveName:          snap.ActiveName,
		ActivePlayerID:      snap.ActivePlayerID,
		DealerIdx:           snap.DealerIdx,
		SmallBlind:          snap.SmallBlind,
		BigBlind:            snap.BigBlind,
		LastRaiseSize:       snap.LastRaiseSize,
		MinRaise:            snap.MinRaise,
		LastWinners:         snap.LastWinners,
		ActionDeadline:      snap.ActionDeadline,
		HandCount:           snap.HandCount,
		ChatMessages:        snap.ChatMessages,
		NextSmallBlind:      snap.NextSmallBlind,
		NextBigBlind:        snap.NextBigBlind,
		ObserverCount:       observerCount,
		BlindsRaiseDeadline: snap.BlindsRaiseDeadline,
		HandHistory:         snap.HandHistory,
		CreatorID:           snap.CreatorID,
		SubPots:             snap.SubPots,
		StartingChips:       startingChips,
		MaxPlayers:          snap.MaxPlayers,
		AutoDeal:            snap.AutoDeal,
		AutoDealDeadline:    snap.AutoDealDeadline,
		HasPassword:         snap.HasPassword,
		RabbitBoard:         snap.RabbitBoard,
		CanRabbitHunt:       snap.CanRabbitHunt,
		TournamentResult:    tournamentResult,
		Ante:                snap.Ante,
		AnteMode:            snap.AnteMode,
		RunItTwiceEnabled:   snap.RunItTwiceEnabled,
		RunItTwicePending:   snap.RunItTwicePending,
		RunItTwiceEligible:  snap.RunItTwiceEligible,
		RunItTwiceVotes:     snap.RunItTwiceVotes,
		SecondBoard:         snap.SecondBoard,
		RunItTwiceActive:    snap.RunItTwiceActive,
	}
}

func (sg *SafeGame) GetStatus(requestingPlayerID string, observerCount int, startingChips int) types.GameStateResponse {
	snap := sg.getSnapshot()
	return snap.toResponse(requestingPlayerID, observerCount, startingChips)
}

func (sg *SafeGame) GetGame() *game.Game {
	return sg.game
}


func (sg *SafeGame) Lock() {
	sg.mu.Lock()
}

func (sg *SafeGame) Unlock() {
	sg.mu.Unlock()
}

func (sg *SafeGame) RLock() {
	sg.mu.RLock()
}

func (sg *SafeGame) RUnlock() {
	sg.mu.RUnlock()
}
