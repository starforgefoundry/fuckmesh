// Command fuckmesh-mcp gives the mesh tools of the fuckmesh program to agents, over stdio.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	program = "fuckmesh"
	version = "0.1.0"
)

type meshInput struct {
	Path string `json:"path" jsonschema:"absolute path of the STL file, in mm"`
}

type repairInput struct {
	Path   string `json:"path" jsonschema:"absolute path of the STL file, in mm"`
	Output string `json:"output" jsonschema:"absolute path of the new STL file"`
}

type cutInput struct {
	Path   string  `json:"path" jsonschema:"absolute path of the STL file, in mm"`
	Folder string  `json:"folder" jsonschema:"absolute path of an empty or new folder for the pieces"`
	MaxX   float64 `json:"max_x" jsonschema:"largest width of a piece in mm"`
	MaxY   float64 `json:"max_y" jsonschema:"largest depth of a piece in mm"`
}

type splitInput struct {
	Path   string `json:"path" jsonschema:"absolute path of the STL file, in mm"`
	Folder string `json:"folder" jsonschema:"absolute path of an empty or new folder for the parts"`
	Count  int    `json:"count" jsonschema:"number of parts in the file"`
}

type tools struct{ binary string }

func main() {
	binary := flag.String("fuckmesh", findBinary(), "path of the native fuckmesh program")
	flag.Parse()
	if err := (tools{*binary}).server().Run(context.Background(), &mcp.StdioTransport{}); err != nil {
		log.Fatal(err)
	}
}

// findBinary looks next to this program first, because both are built into the same folder.
func findBinary() string {
	if self, err := os.Executable(); err == nil {
		if path := filepath.Join(filepath.Dir(self), program); isFile(path) {
			return path
		}
	}
	return program
}

func isFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func (t tools) server() *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: program, Version: version}, nil)
	mcp.AddTool(server, &mcp.Tool{Name: "inspect", Description: "Get the size, volume, triangle count, open edges and non-manifold edges of an STL file."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in meshInput) (*mcp.CallToolResult, any, error) {
			return t.run(ctx, []string{in.Path}, "inspect", in.Path)
		})
	mcp.AddTool(server, &mcp.Tool{Name: "repair", Description: "Close holes, join edges and remove crossed surfaces of an STL file. Writes a new file."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in repairInput) (*mcp.CallToolResult, any, error) {
			return t.run(ctx, []string{in.Path, in.Output}, "repair", in.Path, in.Output)
		})
	mcp.AddTool(server, &mcp.Tool{Name: "cut", Description: "Cut a large STL file into a grid of closed pieces that fit a printer bed. It cuts the width and the depth, not the height."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in cutInput) (*mcp.CallToolResult, any, error) {
			if in.MaxX <= 0 || in.MaxY <= 0 {
				return nil, nil, errors.New("max_x and max_y must be larger than 0")
			}
			return t.run(ctx, []string{in.Path, in.Folder}, "plate", in.Path, in.Folder, millimetres(in.MaxX), millimetres(in.MaxY))
		})
	mcp.AddTool(server, &mcp.Tool{Name: "split", Description: "Separate the parts in one STL file, also when they touch each other. You must know the number of parts."},
		func(ctx context.Context, _ *mcp.CallToolRequest, in splitInput) (*mcp.CallToolResult, any, error) {
			if in.Count < 1 {
				return nil, nil, errors.New("count must be at least 1")
			}
			return t.run(ctx, []string{in.Path, in.Folder}, "parts", in.Path, in.Folder, strconv.Itoa(in.Count))
		})
	return server
}

func millimetres(v float64) string { return strconv.FormatFloat(v, 'f', -1, 64) }

func (t tools) run(ctx context.Context, paths []string, args ...string) (*mcp.CallToolResult, any, error) {
	for _, path := range paths {
		if !filepath.IsAbs(path) {
			return nil, nil, fmt.Errorf("%q is not an absolute path", path)
		}
	}
	if !isFile(paths[0]) {
		return nil, nil, fmt.Errorf("%s does not exist", paths[0])
	}
	out, err := exec.CommandContext(ctx, t.binary, args...).CombinedOutput()
	text := strings.TrimSpace(string(out))
	if err != nil {
		return nil, nil, fmt.Errorf("%w: %s", err, text)
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}, nil, nil
}
