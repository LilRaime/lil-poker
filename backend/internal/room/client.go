package room

import (
	"sync"

	"github.com/gorilla/websocket"

	"lil-poker/internal/types"
)

type WsClient struct {
	Conn     *websocket.Conn
	PlayerID string
	Username string
	Send     chan types.GameStateResponse
	mu       sync.RWMutex
	closed   bool
}

func NewWsClient(conn *websocket.Conn, playerID, username string) *WsClient {
	return &WsClient{
		Conn:     conn,
		PlayerID: playerID,
		Username: username,
		Send:     make(chan types.GameStateResponse, 64),
	}
}

func (c *WsClient) TrySend(msg types.GameStateResponse) bool {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if c.closed {
		return false
	}
	select {
	case c.Send <- msg:
		return true
	default:
		return false
	}
}

func (c *WsClient) Close() {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	c.closed = true
	close(c.Send)
	c.mu.Unlock()
	_ = c.Conn.Close()
}
