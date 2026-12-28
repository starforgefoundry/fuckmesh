package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const cube = `solid cube
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 0 100 0 vertex 100 100 0 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 100 100 0 vertex 100 0 0 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 100 vertex 100 0 100 vertex 100 100 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 100 vertex 100 100 100 vertex 0 100 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 100 0 0 vertex 100 0 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 100 0 100 vertex 0 0 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 100 0 vertex 0 100 100 vertex 100 100 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 100 0 vertex 100 100 100 vertex 100 100 0 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 0 0 100 vertex 0 100 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 0 vertex 0 100 100 vertex 0 100 0 endloop endfacet
facet normal 0 0 0 outer loop vertex 100 0 0 vertex 100 100 0 vertex 100 100 100 endloop endfacet
facet normal 0 0 0 outer loop vertex 100 0 0 vertex 100 100 100 vertex 100 0 100 endloop endfacet
endsolid cube`

func TestTools(t *testing.T) {
	binary := os.Getenv("FUCKMESH")
	if binary == "" {
		t.Skip("FUCKMESH is not set to the native program")
	}
	ctx, folder := context.Background(), t.TempDir()
	in := filepath.Join(folder, "cube.stl")
	if err := os.WriteFile(in, []byte(cube), 0o600); err != nil {
		t.Fatal(err)
	}
	near, far := mcp.NewInMemoryTransports()
	if _, err := (tools{binary}).server().Connect(ctx, near, nil); err != nil {
		t.Fatal(err)
	}
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil).Connect(ctx, far, nil)
	if err != nil {
		t.Fatal(err)
	}
	call := func(name string, args map[string]any) (string, bool) {
		result, err := session.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil {
			t.Fatal(err)
		}
		return result.Content[0].(*mcp.TextContent).Text, result.IsError
	}

	if text, failed := call("inspect", map[string]any{"path": in}); failed || !strings.Contains(text, "100 x 100 x 100 mm, open 0") {
		t.Errorf("inspect = %s", text)
	}
	pieces := filepath.Join(folder, "pieces")
	if text, failed := call("cut", map[string]any{"path": in, "folder": pieces, "max_x": 60, "max_y": 120}); failed {
		t.Errorf("cut = %s", text)
	}
	if files, _ := filepath.Glob(filepath.Join(pieces, "*.stl")); len(files) != 2 {
		t.Errorf("cut wrote %v", files)
	}
	if text, failed := call("inspect", map[string]any{"path": "cube.stl"}); !failed || !strings.Contains(text, "absolute") {
		t.Errorf("relative path = %s", text)
	}
}
