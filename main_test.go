package main

import (
	"testing"

	"github.com/prusa3d/prusa-connect/sdk/routesapi"
	"github.com/prusa3d/prusa-connect/sdk/wirerpc"
)

func TestHandshakeAndInfoValid(t *testing.T) {
	line, err := handshakeLine()
	if err != nil {
		t.Fatalf("handshakeLine failed: %v", err)
	}
	if line == "" {
		t.Fatal("handshakeLine returned empty string")
	}

	info, err := buildInfo()
	if err != nil {
		t.Fatalf("buildInfo (routesapi.Describe) failed: %v", err)
	}
	if err := info.Validate(); err != nil {
		t.Fatalf("info.Validate failed: %v", err)
	}
	if !info.Answers(routesapi.MethodServe) {
		t.Fatalf("expected info to answer %s", routesapi.MethodServe)
	}
	if !info.Answers(wirerpc.MethodConfigure) {
		t.Fatalf("expected info to answer %s", wirerpc.MethodConfigure)
	}
}
