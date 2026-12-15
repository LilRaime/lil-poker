package room

import (
	"sync"

	"golang.org/x/crypto/bcrypt"
)

const (
	MinRoomPasswordLen = 4
	MaxRoomPasswordLen = 72
)

type roomAccess struct {
	mu           sync.RWMutex
	passwordHash string
	allowed      map[string]struct{}
	botNames     map[string]struct{}
}

func HashRoomPassword(password string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	return string(h), nil
}

func (a *roomAccess) init(passwordHash, creatorID string) {
	a.passwordHash = passwordHash
	a.allowed = make(map[string]struct{})
	a.botNames = make(map[string]struct{})
	if creatorID != "" {
		a.allowed[creatorID] = struct{}{}
	}
}

func (room *Room) HasPassword() bool {
	room.access.mu.RLock()
	defer room.access.mu.RUnlock()
	return room.access.passwordHash != ""
}

func (room *Room) CheckPassword(password string) bool {
	room.access.mu.RLock()
	hash := room.access.passwordHash
	room.access.mu.RUnlock()
	if hash == "" {
		return true
	}
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)) == nil
}

func (room *Room) GrantAccess(userID string) {
	if userID == "" {
		return
	}
	room.access.mu.Lock()
	room.access.allowed[userID] = struct{}{}
	room.access.mu.Unlock()
}

func (room *Room) AllowBotName(name string) {
	if name == "" {
		return
	}
	room.access.mu.Lock()
	room.access.botNames[name] = struct{}{}
	room.access.mu.Unlock()
}

func (room *Room) CanAccess(userID, username string) bool {
	room.access.mu.Lock()
	defer room.access.mu.Unlock()
	if room.access.passwordHash == "" {
		return true
	}
	if _, ok := room.access.allowed[userID]; ok {
		return true
	}
	if _, ok := room.access.botNames[username]; ok {
		delete(room.access.botNames, username)
		room.access.allowed[userID] = struct{}{}
		return true
	}
	return false
}
