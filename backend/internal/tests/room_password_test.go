package tests

import (
	"testing"

	"lil-poker/internal/room"
)

func TestRoomPasswordAccess(t *testing.T) {
	rm := room.NewRoomManager("test", nil)
	defer rm.Close()

	hash, err := room.HashRoomPassword("secret")
	if err != nil {
		t.Fatalf("hash: %v", err)
	}

	r := rm.CreateRoom("PRIV01", "Private", "creator", 6, 50, 100, 5, 10000, 3, 20, hash)
	if !r.HasPassword() || !r.Info().HasPassword {
		t.Fatal("expected room to be password protected")
	}
	if !r.CanAccess("creator", "creator") {
		t.Error("creator must always have access")
	}
	if r.CanAccess("guest", "guest") {
		t.Error("stranger must not have access before unlocking")
	}
	if r.CheckPassword("wrong") {
		t.Error("wrong password accepted")
	}
	if !r.CheckPassword("secret") {
		t.Fatal("correct password rejected")
	}
	r.GrantAccess("guest")
	if !r.CanAccess("guest", "guest") {
		t.Error("unlocked user must have access")
	}

	r.AllowBotName("CFR_Bot_abcd")
	if !r.CanAccess("bot-uuid", "CFR_Bot_abcd") {
		t.Error("spawned bot must be admitted")
	}
	if r.CanAccess("other-uuid", "CFR_Bot_abcd") {
		t.Error("bot name must be single-use")
	}

	pub := rm.CreateRoom("PUB001", "Public", "creator", 6, 50, 100, 5, 10000, 3, 20, "")
	if pub.HasPassword() || !pub.CanAccess("anyone", "anyone") {
		t.Error("public room must be open")
	}
}
