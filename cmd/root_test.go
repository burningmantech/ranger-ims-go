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
	"bytes"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/burningmantech/ranger-ims-go/api"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type testStdio struct {
	stdio

	out *bytes.Buffer
	err *bytes.Buffer
}

func newTestStdio() testStdio {
	var out, errOut bytes.Buffer
	return testStdio{
		stdio: stdio{in: strings.NewReader(""), out: &out, err: &errOut},
		out:   &out,
		err:   &errOut,
	}
}

func TestRunNoArgsPrintsUsage(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), nil, std.stdio)
	assert.Equal(t, 0, code)
	assert.Contains(t, std.out.String(), "Commands:")
	assert.Contains(t, std.out.String(), "serve")
	assert.Contains(t, std.out.String(), "healthcheck")
	assert.Contains(t, std.out.String(), "add-user")
	assert.Empty(t, std.err.String())
}

func TestRunHelp(t *testing.T) {
	t.Parallel()

	std := newTestStdio()
	code := run(t.Context(), []string{"help"}, std.stdio)
	assert.Equal(t, 0, code)
	assert.Contains(t, std.out.String(), "Commands:")

	std = newTestStdio()
	code = run(t.Context(), []string{"--help"}, std.stdio)
	assert.Equal(t, 0, code)
	assert.Contains(t, std.out.String(), "Commands:")

	std = newTestStdio()
	code = run(t.Context(), []string{"-h"}, std.stdio)
	assert.Equal(t, 0, code)
	assert.Contains(t, std.out.String(), "Commands:")
}

func TestRunUnknownCommand(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), []string{"hash_password", "--password", "x"}, std.stdio)
	assert.Equal(t, 2, code)
	assert.Contains(t, std.err.String(), `unknown command "hash_password"`)
	assert.Contains(t, std.err.String(), "Commands:")
	assert.Empty(t, std.out.String())
}

func TestRunCommandHelp(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), []string{"add-user", "-h"}, std.stdio)
	assert.Equal(t, 0, code)
	assert.Contains(t, std.err.String(), "bootstrapping")
	assert.Contains(t, std.err.String(), "-password-stdin")
}

func TestRunUnknownFlag(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), []string{"healthcheck", "--server", "http://localhost"}, std.stdio)
	assert.Equal(t, 2, code)
	assert.Contains(t, std.err.String(), "flag provided but not defined: -server")
}

func TestRunUnexpectedArgs(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), []string{"serve", "now"}, std.stdio)
	assert.Equal(t, 2, code)
	assert.Contains(t, std.err.String(), "unexpected arguments: now")
}

func TestRunHealthCheckMissingServerURL(t *testing.T) {
	t.Parallel()
	std := newTestStdio()

	code := run(t.Context(), []string{"healthcheck"}, std.stdio)
	assert.Equal(t, 2, code)
	assert.Contains(t, std.err.String(), "required flag --server-url not set")
}

func TestRunHealthCheck(t *testing.T) {
	t.Parallel()
	ser := httptest.NewServer(api.AddBasicHandlers(nil))
	t.Cleanup(ser.Close)
	std := newTestStdio()

	code := run(t.Context(), []string{"healthcheck", "--server-url", ser.URL}, std.stdio)
	require.Equal(t, 0, code)
}

func TestRunHealthCheckDeprecatedServerURLFlag(t *testing.T) {
	t.Parallel()
	ser := httptest.NewServer(api.AddBasicHandlers(nil))
	t.Cleanup(ser.Close)
	std := newTestStdio()

	code := run(t.Context(), []string{"healthcheck", "--server_url", ser.URL}, std.stdio)
	require.Equal(t, 0, code)
}

func TestParseAddUserFlags(t *testing.T) {
	t.Parallel()

	// Only --handle is required, and --onsite is left nil when not given.
	std := newTestStdio()
	opts, code, ok := parseAddUserFlags([]string{"--handle", "Newbie"}, std.stdio)
	require.True(t, ok)
	assert.Equal(t, 0, code)
	assert.Equal(t, addUserOptions{
		envFilename:   ".env",
		handle:        "Newbie",
		email:         "",
		onsite:        nil,
		passwordStdin: false,
	}, opts)

	// Every flag set
	std = newTestStdio()
	opts, _, ok = parseAddUserFlags([]string{
		"--handle", "Newbie", "--email", "n@example.com", "--onsite",
		"--password-stdin", "--envfile", "other.env",
	}, std.stdio)
	require.True(t, ok)
	assert.Equal(t, addUserOptions{
		envFilename:   "other.env",
		handle:        "Newbie",
		email:         "n@example.com",
		onsite:        new(true),
		passwordStdin: true,
	}, opts)

	// An explicit --onsite=false is distinct from leaving it unset
	std = newTestStdio()
	opts, _, ok = parseAddUserFlags([]string{"--handle", "Oldtimer", "--onsite=false"}, std.stdio)
	require.True(t, ok)
	assert.Equal(t, new(false), opts.onsite)

	// Missing --handle
	std = newTestStdio()
	_, code, ok = parseAddUserFlags([]string{"--email", "n@example.com"}, std.stdio)
	assert.False(t, ok)
	assert.Equal(t, 2, code)
	assert.Contains(t, std.err.String(), "required flag --handle not set")
}
