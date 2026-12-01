//
// See the file COPYRIGHT for copyright information.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//

package cmd

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"
)

const appName = "ranger-ims-go"

// stdio is a command's standard streams, swappable in tests.
type stdio struct {
	in  io.Reader
	out io.Writer
	err io.Writer
}

type command struct {
	name    string
	summary string
	run     func(ctx context.Context, args []string, std stdio) (exitCode int)
}

var commands = []command{
	serveCommand,
	healthCheckCommand,
	addUserCommand,
}

func Execute() {
	std := stdio{in: os.Stdin, out: os.Stdout, err: os.Stderr}
	os.Exit(run(context.Background(), os.Args[1:], std))
}

func run(ctx context.Context, args []string, std stdio) (exitCode int) {
	if len(args) == 0 {
		printUsage(std.out)
		return 0
	}
	switch args[0] {
	case "help", "-h", "-help", "--help":
		printUsage(std.out)
		return 0
	}
	for _, c := range commands {
		if c.name == args[0] {
			return c.run(ctx, args[1:], std)
		}
	}
	_, _ = fmt.Fprintf(std.err, "Error: unknown command %q\n\n", args[0])
	printUsage(std.err)
	return 2
}

func printUsage(w io.Writer) {
	var b strings.Builder
	b.WriteString("The Black Rock Ranger IMS server\n\n")
	fmt.Fprintf(&b, "Usage:\n  %v <command> [flags]\n\nCommands:\n", appName)
	for _, c := range commands {
		fmt.Fprintf(&b, "  %-12v %v\n", c.name, c.summary)
	}
	fmt.Fprintf(&b, "\nUse \"%v <command> -h\" for more about a command.\n", appName)
	_, _ = io.WriteString(w, b.String())
}

// newFlagSet takes the name and long description rather than a command, since
// a command's run func referring back to its own command is an init cycle.
func newFlagSet(name, long string, std stdio) *flag.FlagSet {
	fs := flag.NewFlagSet(name, flag.ContinueOnError)
	fs.SetOutput(std.err)
	fs.Usage = func() {
		_, _ = fmt.Fprintf(fs.Output(), "%v\n\nUsage:\n  %v %v [flags]\n\nFlags:\n", long, appName, name)
		fs.PrintDefaults()
	}
	return fs
}

// parseFlags parses a command's flags. When ok is false, the command should
// stop and return exitCode.
func parseFlags(fs *flag.FlagSet, args []string) (exitCode int, ok bool) {
	err := fs.Parse(args)
	if errors.Is(err, flag.ErrHelp) {
		return 0, false
	}
	if err != nil {
		// The FlagSet has already printed the error and usage.
		return 2, false
	}
	if fs.NArg() > 0 {
		return usageError(fs, "unexpected arguments: %v", strings.Join(fs.Args(), " ")), false
	}
	return 0, true
}

func requireFlag(fs *flag.FlagSet, name string) (exitCode int, ok bool) {
	if fs.Lookup(name).Value.String() == "" {
		return usageError(fs, "required flag --%v not set", name), false
	}
	return 0, true
}

func usageError(fs *flag.FlagSet, format string, args ...any) (exitCode int) {
	_, _ = fmt.Fprintf(fs.Output(), "Error: "+format+"\n\n", args...)
	fs.Usage()
	return 2
}
