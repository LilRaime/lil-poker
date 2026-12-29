package room

import (
	"log/slog"
	"sync"

	"lil-poker/internal/card"
	"lil-poker/internal/types"
)

type WSManager struct {
	clientsMu     sync.RWMutex
	clients       map[*WsClient]bool
	sg            *SafeGame
	StartingChips int
}

func NewWSManager(sg *SafeGame, startingChips int) *WSManager {
	return &WSManager{
		clients:       make(map[*WsClient]bool),
		sg:            sg,
		StartingChips: startingChips,
	}
}

func (wsm *WSManager) Register(client *WsClient) {
	wsm.clientsMu.Lock()
	defer wsm.clientsMu.Unlock()
	wsm.clients[client] = true
}

func (wsm *WSManager) Unregister(client *WsClient) {
	wsm.clientsMu.Lock()
	deleted := false
	if _, ok := wsm.clients[client]; ok {
		delete(wsm.clients, client)
		deleted = true
	}
	wsm.clientsMu.Unlock()

	if deleted {
		client.Close()
	}
}

func (wsm *WSManager) GetObserverCount() int {
	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()

	wsm.sg.mu.RLock()
	players := wsm.sg.game.Players
	playerIDs := make(map[string]bool)
	for _, p := range players {
		playerIDs[p.ID] = true
	}
	wsm.sg.mu.RUnlock()

	count := 0
	for client := range wsm.clients {
		if !playerIDs[client.PlayerID] {
			count++
		}
	}
	return count
}

func (wsm *WSManager) getObserverSummary() (int, []string) {
	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()

	wsm.sg.mu.RLock()
	players := wsm.sg.game.Players
	playerIDs := make(map[string]bool, len(players))
	for _, p := range players {
		playerIDs[p.ID] = true
	}
	wsm.sg.mu.RUnlock()

	count := 0
	nameMap := make(map[string]bool)
	for client := range wsm.clients {
		if !playerIDs[client.PlayerID] {
			count++
			if client.Username != "" {
				nameMap[client.Username] = true
			}
		}
	}

	names := make([]string, 0, len(nameMap))
	for name := range nameMap {
		names = append(names, name)
	}
	return count, names
}

func (wsm *WSManager) Broadcast() {
	snap := wsm.sg.getSnapshot()
	observerCount, observers := wsm.getObserverSummary()

	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()

	for client := range wsm.clients {
		resp := snap.toResponse(client.PlayerID, observerCount, wsm.StartingChips)
		resp.Observers = observers
		if !client.TrySend(resp) {
			slog.Warn("WS send queue full or closed, dropping update")
		}
	}
}

func (wsm *WSManager) GetObserverNames() []string {
	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()

	wsm.sg.mu.RLock()
	players := wsm.sg.game.Players
	playerIDs := make(map[string]bool)
	for _, p := range players {
		playerIDs[p.ID] = true
	}
	wsm.sg.mu.RUnlock()

	nameMap := make(map[string]bool)
	for client := range wsm.clients {
		if !playerIDs[client.PlayerID] && client.Username != "" {
			nameMap[client.Username] = true
		}
	}

	names := make([]string, 0, len(nameMap))
	for name := range nameMap {
		names = append(names, name)
	}
	return names
}

func (wsm *WSManager) DisconnectPlayer(playerID string) {
	if playerID == "" {
		return
	}
	wsm.clientsMu.Lock()
	var clientsToDisconnect []*WsClient
	for client := range wsm.clients {
		if client.PlayerID == playerID {
			clientsToDisconnect = append(clientsToDisconnect, client)
			delete(wsm.clients, client)
		}
	}
	wsm.clientsMu.Unlock()

	for _, client := range clientsToDisconnect {
		collisionMsg := types.GameStateResponse{
			Players: []types.PlayerStatus{},
			Board:   []card.Card{},
			Phase:   "Collision",
		}
		client.TrySend(collisionMsg)
		client.Close()
	}
}

type ConnectedClient struct {
	PlayerID string
	Username string
}

func (wsm *WSManager) IsPlayerConnected(playerID string) bool {
	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()
	for client := range wsm.clients {
		if client.PlayerID == playerID {
			return true
		}
	}
	return false
}

func (wsm *WSManager) ConnectedClients() []ConnectedClient {
	wsm.clientsMu.RLock()
	defer wsm.clientsMu.RUnlock()
	seen := make(map[string]struct{}, len(wsm.clients))
	out := make([]ConnectedClient, 0, len(wsm.clients))
	for client := range wsm.clients {
		if client.PlayerID == "" {
			continue
		}
		if _, exists := seen[client.PlayerID]; exists {
			continue
		}
		seen[client.PlayerID] = struct{}{}
		out = append(out, ConnectedClient{
			PlayerID: client.PlayerID,
			Username: client.Username,
		})
	}
	return out
}

func (wsm *WSManager) Close() {
	closedState := types.GameStateResponse{
		Players: []types.PlayerStatus{},
		Board:   []card.Card{},
		Phase:   "Closed",
	}

	wsm.clientsMu.Lock()
	clientsCopy := make([]*WsClient, 0, len(wsm.clients))
	for client := range wsm.clients {
		client.TrySend(closedState)
		clientsCopy = append(clientsCopy, client)
		delete(wsm.clients, client)
	}
	wsm.clientsMu.Unlock()

	for _, client := range clientsCopy {
		client.Close()
	}
}
