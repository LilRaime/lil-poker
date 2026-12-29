package api

import (
	"log/slog"
	"time"

	"lil-poker/internal/game"
	"lil-poker/internal/room"
)

func cancelAutoDealLocked(r *room.Room) {
	if r.AutoDealCancel != nil {
		close(r.AutoDealCancel)
		r.AutoDealCancel = nil
	}
	r.Sg.SetAutoDealDeadline(0)
}

func (s *Server) cancelAutoDeal(r *room.Room) {
	r.TimerMu.Lock()
	cancelAutoDealLocked(r)
	r.TimerMu.Unlock()
}

func (s *Server) scheduleAutoDeal(r *room.Room) {
	if !r.Sg.GetAutoDeal() {
		return
	}

	r.Sg.RLock()
	g := r.Sg.GetGame()
	eligible := 0
	if g.Phase == game.PhaseWaiting && g.HandCount > 0 {
		for _, p := range g.Players {
			if p.Chips > 0 && !p.SittingOut {
				eligible++
			}
		}
	}
	r.Sg.RUnlock()

	if eligible < 2 {
		s.cancelAutoDeal(r)
		return
	}

	delay := s.autoDealDelay
	if delay <= 0 {
		delay = 5 * time.Second
	}

	r.TimerMu.Lock()
	cancelAutoDealLocked(r)
	ch := make(chan struct{})
	r.AutoDealCancel = ch
	deadline := time.Now().Add(delay).UnixMilli()
	r.Sg.SetAutoDealDeadline(deadline)
	r.TimerMu.Unlock()

	s.broadcast(r)

	go func(cancelCh chan struct{}, d time.Duration) {
		select {
		case <-cancelCh:
			return
		case <-time.After(d):
			if !r.Sg.GetAutoDeal() {
				r.Sg.SetAutoDealDeadline(0)
				return
			}
			if _, err := s.startHand(r); err != nil {
				r.TimerMu.Lock()
				if r.AutoDealCancel == cancelCh {
					r.AutoDealCancel = nil
					r.Sg.SetAutoDealDeadline(0)
				}
				r.TimerMu.Unlock()
				s.broadcast(r)
			}
		}
	}(ch, delay)
}

func (s *Server) resetTimer(r *room.Room) {
	r.TimerMu.Lock()

	if r.TimerCancel != nil {
		close(r.TimerCancel)
		r.TimerCancel = nil
	}
	cancelAutoDealLocked(r)

	timeout := s.turnTimeout
	if r.TurnTimeoutSecs > 0 {
		timeout = time.Duration(r.TurnTimeoutSecs) * time.Second
	}

	r.Sg.Lock()
	g := r.Sg.GetGame()
	isRITPending := g.RunItTwicePending
	isActive := !isRITPending && g.Phase != game.PhaseWaiting && g.ActiveIdx >= 0 && g.ActiveIdx < len(g.Players)

	var activeID string
	if isRITPending {
		r.Sg.SetActionDeadline(time.Now().Add(10 * time.Second).UnixMilli())
	} else if isActive {
		activeID = g.Players[g.ActiveIdx].ID
		r.Sg.SetActionDeadline(time.Now().Add(timeout).UnixMilli())
	} else {
		r.Sg.SetActionDeadline(0)
	}
	r.Sg.Unlock()

	if isRITPending {
		r.TimerCancel = make(chan struct{})
		cancelChan := r.TimerCancel
		r.TimerMu.Unlock()

		go func(ch chan struct{}) {
			select {
			case <-ch:
				return
			case <-time.After(10 * time.Second):
				s.HandleRunItTwiceTimeout(r)
			}
		}(cancelChan)
		return
	}

	if !isActive {
		r.TimerMu.Unlock()
		s.scheduleAutoDeal(r)
		return
	}

	r.TimerCancel = make(chan struct{})
	cancelChan := r.TimerCancel
	r.TimerMu.Unlock()

	go func(pID string, ch chan struct{}, t time.Duration) {
		select {
		case <-ch:
			return
		case <-time.After(t):
			s.HandleTurnTimeout(r, pID)
		}
	}(activeID, cancelChan, timeout)
}

func (s *Server) HandleTurnTimeout(r *room.Room, playerID string) {
	r.Sg.Lock()
	g := r.Sg.GetGame()

	if g.Phase == game.PhaseWaiting || g.ActiveIdx < 0 || g.ActiveIdx >= len(g.Players) {
		r.Sg.Unlock()
		return
	}
	activePlayer := g.Players[g.ActiveIdx]
	if activePlayer.ID != playerID {
		r.Sg.Unlock()
		return
	}

	activePlayer.TimeoutCount++
	autoSitOut := activePlayer.TimeoutCount >= 2

	action := game.ActionFold
	if activePlayer.Bet == g.CurrentBet {
		action = game.ActionCheck
	}

	slog.Info("Player timed out", "room_id", r.ID, "player", activePlayer.Name, "action", actionStr(action))

	err := g.Act(playerID, action, 0)
	var chipUpdates map[string]int
	if err == nil {
		r.Sg.UpdateHandEvaluations()
		r.Sg.CheckRecordHandHistoryLocked()
		if g.Phase == game.PhaseWaiting {
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
		}
	}

	if autoSitOut {
		slog.Warn("Player auto sit-out due to timeouts", "room_id", r.ID, "player", activePlayer.Name, "timeouts", activePlayer.TimeoutCount)
		_ = g.SitOut(playerID)
		r.Sg.UpdateHandEvaluations()
		r.Sg.CheckRecordHandHistoryLocked()
		if g.Phase == game.PhaseWaiting && chipUpdates == nil {
			chipUpdates = make(map[string]int, len(g.Players))
			for _, p := range g.Players {
				chipUpdates[p.ID] = p.Chips
			}
		}
	}
	completedHand := g.ConsumeCompletedHand()
	r.Sg.Unlock()

	s.persistCompletedHand(r, completedHand)

	if r.StartingChips == 0 {
		s.flushChipsAsync(chipUpdates)
	}
	s.broadcast(r)
	s.resetTimer(r)
}

func (s *Server) HandleRunItTwiceTimeout(r *room.Room) {
	var (
		resolved      bool
		completedHand *game.CompletedHand
		chipUpdates   map[string]int
	)
	r.Sg.Lock()
	g := r.Sg.GetGame()
	if g.RunItTwicePending {
		resolved = true
		g.ResolveRunItTwice(false)
		r.Sg.UpdateHandEvaluations()
		r.Sg.CheckRecordHandHistoryLocked()
		completedHand = g.ConsumeCompletedHand()
		chipUpdates = make(map[string]int, len(g.Players))
		for _, p := range g.Players {
			chipUpdates[p.ID] = p.Chips
		}
	}
	r.Sg.Unlock()

	if !resolved {
		return
	}
	s.persistCompletedHand(r, completedHand)
	if r.StartingChips == 0 {
		s.flushChipsAsync(chipUpdates)
	}
	r.Sg.AddSystemMessage("Run It Twice timed out — running it once.")
	s.broadcast(r)
	s.resetTimer(r)
}

func actionStr(a game.Action) string {
	if a == game.ActionCheck {
		return "check"
	}
	return "fold"
}
