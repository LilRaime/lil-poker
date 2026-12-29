package hand

import (
	"math"
	"math/rand"
	"sort"

	"lil-poker/internal/card"
)

type EquityPlayer struct {
	ID   string
	Hole []card.Card
}

type EquityStat struct {
	EquityPct float64
	Outs      int
}

const preflopMonteCarloTrials = 3000

func round1(v float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return math.Round(v*10) / 10
}

func cardIndex(c card.Card) int {
	return int(c.Suit)*13 + (int(c.Rank) - int(card.Two))
}

func buildRemainingDeck(used [52]bool) []card.Card {
	deck := make([]card.Card, 0, 52)
	for s := card.Spades; s <= card.Clubs; s++ {
		for r := card.Two; r <= card.Ace; r++ {
			c := card.New(r, s)
			if !used[cardIndex(c)] {
				deck = append(deck, c)
			}
		}
	}
	return deck
}

func seedFromPlayers(players []EquityPlayer) int64 {
	ids := make([]int, 0, len(players)*2)
	for _, p := range players {
		for _, c := range p.Hole {
			ids = append(ids, cardIndex(c))
		}
	}
	sort.Ints(ids)
	var h uint64 = 14695981039346656037
	for _, v := range ids {
		h ^= uint64(v + 1)
		h *= 1099511628211
	}
	return int64(h)
}

func tallyBoardOutcome(players []EquityPlayer, board [5]card.Card, wins []float64, buf []card.Card) {
	best := evalResult{rank: -1}
	winners := 0
	var winnerIdx [16]int
	for i, p := range players {
		buf[0] = p.Hole[0]
		buf[1] = p.Hole[1]
		buf[2] = board[0]
		buf[3] = board[1]
		buf[4] = board[2]
		buf[5] = board[3]
		buf[6] = board[4]
		res := evaluateBest(buf[:7])
		cmp := compareEvalResult(res, best)
		if cmp > 0 {
			best = res
			winnerIdx[0] = i
			winners = 1
		} else if cmp == 0 {
			if winners < len(winnerIdx) {
				winnerIdx[winners] = i
			}
			winners++
		}
	}
	if winners == 0 {
		return
	}
	share := 1.0 / float64(winners)
	limit := winners
	if limit > len(winnerIdx) {
		limit = len(winnerIdx)
	}
	for k := 0; k < limit; k++ {
		wins[winnerIdx[k]] += share
	}
}

func countOuts(players []EquityPlayer, streetBoard []card.Card, remaining []card.Card) []int {
	n := len(players)
	outs := make([]int, n)
	boardLen := len(streetBoard)
	if boardLen < 3 || boardLen > 4 {
		return outs
	}

	curBuf := make([]card.Card, 2+boardLen)
	curBest := evalResult{rank: -1}
	curLeaders := 0
	curLeaderIdx := -1
	for i, p := range players {
		curBuf[0] = p.Hole[0]
		curBuf[1] = p.Hole[1]
		copy(curBuf[2:], streetBoard)
		res := evaluateBest(curBuf)
		cmp := compareEvalResult(res, curBest)
		if cmp > 0 {
			curBest = res
			curLeaders = 1
			curLeaderIdx = i
		} else if cmp == 0 {
			curLeaders++
			curLeaderIdx = -1
		}
	}

	nextBuf := make([]card.Card, 2+boardLen+1)
	for _, nextCard := range remaining {
		best := evalResult{rank: -1}
		leaders := 0
		leaderIdx := -1
		for i, p := range players {
			nextBuf[0] = p.Hole[0]
			nextBuf[1] = p.Hole[1]
			copy(nextBuf[2:2+boardLen], streetBoard)
			nextBuf[2+boardLen] = nextCard
			res := evaluateBest(nextBuf)
			cmp := compareEvalResult(res, best)
			if cmp > 0 {
				best = res
				leaders = 1
				leaderIdx = i
			} else if cmp == 0 {
				leaders++
				leaderIdx = -1
			}
		}
		if leaders == 1 && leaderIdx >= 0 && !(curLeaders == 1 && curLeaderIdx == leaderIdx) {
			outs[leaderIdx]++
		}
	}
	return outs
}

func toStreetMap(players []EquityPlayer, wins []float64, total float64, outs []int) map[string]EquityStat {
	out := make(map[string]EquityStat, len(players))
	for i, p := range players {
		pct := 0.0
		if total > 0 {
			pct = round1(wins[i] * 100.0 / total)
		}
		o := 0
		if outs != nil {
			o = outs[i]
		}
		out[p.ID] = EquityStat{
			EquityPct: pct,
			Outs:      o,
		}
	}
	return out
}

func ComputeStreetEquities(players []EquityPlayer, fullBoard []card.Card) map[string]map[string]EquityStat {
	if len(players) < 2 {
		return nil
	}
	var baseUsed [52]bool
	for _, p := range players {
		if len(p.Hole) != 2 {
			return nil
		}
		for _, c := range p.Hole {
			idx := cardIndex(c)
			if idx < 0 || idx >= 52 || baseUsed[idx] {
				return nil
			}
			baseUsed[idx] = true
		}
	}
	for _, c := range fullBoard {
		idx := cardIndex(c)
		if idx < 0 || idx >= 52 || baseUsed[idx] {
			return nil
		}
	}

	result := make(map[string]map[string]EquityStat)
	buf := make([]card.Card, 7)

	preflopDeck := buildRemainingDeck(baseUsed)
	if len(preflopDeck) >= 5 {
		rng := rand.New(rand.NewSource(seedFromPlayers(players)))
		pool := make([]card.Card, len(preflopDeck))
		copy(pool, preflopDeck)
		wins := make([]float64, len(players))
		var b [5]card.Card
		for t := 0; t < preflopMonteCarloTrials; t++ {
			for k := 0; k < 5; k++ {
				j := k + rng.Intn(len(pool)-k)
				pool[k], pool[j] = pool[j], pool[k]
				b[k] = pool[k]
			}
			tallyBoardOutcome(players, b, wins, buf)
		}
		result["preflop"] = toStreetMap(players, wins, float64(preflopMonteCarloTrials), nil)
	}

	if len(fullBoard) >= 3 {
		used := baseUsed
		for i := 0; i < 3; i++ {
			used[cardIndex(fullBoard[i])] = true
		}
		rem := buildRemainingDeck(used)
		wins := make([]float64, len(players))
		total := 0.0
		var b [5]card.Card
		b[0] = fullBoard[0]
		b[1] = fullBoard[1]
		b[2] = fullBoard[2]
		for i := 0; i < len(rem); i++ {
			b[3] = rem[i]
			for j := i + 1; j < len(rem); j++ {
				b[4] = rem[j]
				tallyBoardOutcome(players, b, wins, buf)
				total++
			}
		}
		outs := countOuts(players, fullBoard[:3], rem)
		result["flop"] = toStreetMap(players, wins, total, outs)
	}

	if len(fullBoard) >= 4 {
		used := baseUsed
		for i := 0; i < 4; i++ {
			used[cardIndex(fullBoard[i])] = true
		}
		rem := buildRemainingDeck(used)
		wins := make([]float64, len(players))
		total := 0.0
		var b [5]card.Card
		copy(b[:4], fullBoard[:4])
		for i := 0; i < len(rem); i++ {
			b[4] = rem[i]
			tallyBoardOutcome(players, b, wins, buf)
			total++
		}
		outs := countOuts(players, fullBoard[:4], rem)
		result["turn"] = toStreetMap(players, wins, total, outs)
	}

	if len(fullBoard) == 5 {
		wins := make([]float64, len(players))
		var b [5]card.Card
		copy(b[:], fullBoard)
		tallyBoardOutcome(players, b, wins, buf)
		result["river"] = toStreetMap(players, wins, 1.0, nil)
	}

	return result
}

func ComputeBoardEquity(players []EquityPlayer, board []card.Card) map[string]float64 {
	if len(players) < 2 {
		return nil
	}
	boardLen := len(board)
	if boardLen != 0 && boardLen != 3 && boardLen != 4 && boardLen != 5 {
		return nil
	}
	var used [52]bool
	for _, p := range players {
		if len(p.Hole) != 2 {
			return nil
		}
		for _, c := range p.Hole {
			idx := cardIndex(c)
			if idx < 0 || idx >= 52 || used[idx] {
				return nil
			}
			used[idx] = true
		}
	}
	for _, c := range board {
		idx := cardIndex(c)
		if idx < 0 || idx >= 52 || used[idx] {
			return nil
		}
		used[idx] = true
	}

	buf := make([]card.Card, 7)
	wins := make([]float64, len(players))
	total := 0.0

	switch boardLen {
	case 0:
		rem := buildRemainingDeck(used)
		if len(rem) < 5 {
			return nil
		}
		rng := rand.New(rand.NewSource(seedFromPlayers(players)))
		pool := make([]card.Card, len(rem))
		copy(pool, rem)
		var b [5]card.Card
		for t := 0; t < preflopMonteCarloTrials; t++ {
			for k := 0; k < 5; k++ {
				j := k + rng.Intn(len(pool)-k)
				pool[k], pool[j] = pool[j], pool[k]
				b[k] = pool[k]
			}
			tallyBoardOutcome(players, b, wins, buf)
		}
		total = float64(preflopMonteCarloTrials)
	case 3:
		rem := buildRemainingDeck(used)
		var b [5]card.Card
		copy(b[:3], board)
		for i := 0; i < len(rem); i++ {
			b[3] = rem[i]
			for j := i + 1; j < len(rem); j++ {
				b[4] = rem[j]
				tallyBoardOutcome(players, b, wins, buf)
				total++
			}
		}
	case 4:
		rem := buildRemainingDeck(used)
		var b [5]card.Card
		copy(b[:4], board)
		for i := 0; i < len(rem); i++ {
			b[4] = rem[i]
			tallyBoardOutcome(players, b, wins, buf)
			total++
		}
	case 5:
		var b [5]card.Card
		copy(b[:], board)
		tallyBoardOutcome(players, b, wins, buf)
		total = 1.0
	}

	if total <= 0 {
		return nil
	}
	out := make(map[string]float64, len(players))
	for i, p := range players {
		out[p.ID] = wins[i] / total
	}
	return out
}
