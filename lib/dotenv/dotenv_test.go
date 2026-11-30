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

package dotenv

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func noEnv(string) (string, bool) { return "", false }

func mustParse(t *testing.T, src string) map[string]string {
	t.Helper()
	vars, err := parse(src, noEnv)
	require.NoError(t, err)
	return vars
}

func TestParseBasics(t *testing.T) {
	t.Parallel()

	vars := mustParse(t, "")
	assert.Empty(t, vars)

	vars = mustParse(t, "A=1\nB = two \n\n  C=\nD=x=y\n")
	assert.Equal(t, map[string]string{"A": "1", "B": "two", "C": "", "D": "x=y"}, vars)

	vars = mustParse(t, "A=1\r\nB=2\r\n")
	assert.Equal(t, map[string]string{"A": "1", "B": "2"}, vars)

	vars = mustParse(t, "export A=1\n\texport  B=2\nexporter=3")
	assert.Equal(t, map[string]string{"A": "1", "B": "2", "exporter": "3"}, vars)

	vars = mustParse(t, "A=1\nA=2")
	assert.Equal(t, map[string]string{"A": "2"}, vars)
}

func TestParseComments(t *testing.T) {
	t.Parallel()

	vars := mustParse(t, "# a comment\n  # another\nA=1 # trailing\nB=2\t# tabbed\nC=x#y\nD= # nothing\nE=#nothing")
	assert.Equal(t, map[string]string{"A": "1", "B": "2", "C": "x#y", "D": "", "E": ""}, vars)

	vars = mustParse(t, `A="1 # kept" # dropped`+"\nB='2 # kept' # dropped")
	assert.Equal(t, map[string]string{"A": "1 # kept", "B": "2 # kept"}, vars)
}

func TestParseSingleQuotes(t *testing.T) {
	t.Parallel()

	vars := mustParse(t, `A='lit\n $HOME "q"'`)
	assert.Equal(t, `lit\n $HOME "q"`, vars["A"])

	vars = mustParse(t, "A='line1\nline2'\nB=after")
	assert.Equal(t, map[string]string{"A": "line1\nline2", "B": "after"}, vars)

	vars = mustParse(t, "A=''")
	assert.Equal(t, map[string]string{"A": ""}, vars)
}

func TestParseDoubleQuotes(t *testing.T) {
	t.Parallel()

	vars := mustParse(t, `A="a\nb\tc\"d\\e\$f\qg"`)
	assert.Equal(t, "a\nb\tc\"d\\e$f\\qg", vars["A"])

	vars = mustParse(t, "A=\"line1\nline2\"\nB=after")
	assert.Equal(t, map[string]string{"A": "line1\nline2", "B": "after"}, vars)

	vars = mustParse(t, `A=""`)
	assert.Equal(t, map[string]string{"A": ""}, vars)
}

func TestParseExpansion(t *testing.T) {
	t.Parallel()

	vars := mustParse(t, "HOST=db\nPORT=3306\nURL=$HOST:${PORT}/x\nQ=\"${HOST}-$PORT\"\nS='$HOST'\nMISSING=[$NOPE]\nLONE=a$ b$")
	assert.Equal(t, "db:3306/x", vars["URL"])
	assert.Equal(t, "db-3306", vars["Q"])
	assert.Equal(t, "$HOST", vars["S"])
	assert.Equal(t, "[]", vars["MISSING"])
	assert.Equal(t, "a$ b$", vars["LONE"])

	vars = mustParse(t, `A="\$HOST"`)
	assert.Equal(t, "$HOST", vars["A"])

	vars = mustParse(t, "A=${UNCLOSED")
	assert.Equal(t, "${UNCLOSED", vars["A"])

	// The process environment wins over the file, as it does in Load.
	env := func(k string) (string, bool) {
		if k == "HOST" {
			return "prod", true
		}
		return "", false
	}
	vars, err := parse("HOST=db\nURL=$HOST", env)
	require.NoError(t, err)
	assert.Equal(t, "prod", vars["URL"])
}

func TestParseErrors(t *testing.T) {
	t.Parallel()

	_, err := parse("A=1\nNOEQUALS\n", noEnv)
	require.ErrorContains(t, err, "line 2: expected KEY=VALUE")

	_, err = parse("=1", noEnv)
	require.ErrorContains(t, err, "line 1: invalid key")

	_, err = parse("A B=1", noEnv)
	require.ErrorContains(t, err, "line 1: invalid key")

	_, err = parse("A='open", noEnv)
	require.ErrorContains(t, err, "unterminated single-quoted value")

	_, err = parse(`A="open\"`, noEnv)
	require.ErrorContains(t, err, "unterminated double-quoted value")

	_, err = parse(`A="x" y`, noEnv)
	require.ErrorContains(t, err, `unexpected "y" after quoted value`)
}

func TestLoad(t *testing.T) {
	t.Setenv("DOTENV_TEST_PRESET", "from-env")
	path := filepath.Join(t.TempDir(), ".env")
	require.NoError(t, os.WriteFile(path, []byte("DOTENV_TEST_PRESET=from-file\nDOTENV_TEST_NEW=new\n"), 0o600))
	t.Cleanup(func() { _ = os.Unsetenv("DOTENV_TEST_NEW") })

	require.NoError(t, Load(path))
	assert.Equal(t, "from-env", os.Getenv("DOTENV_TEST_PRESET"))
	assert.Equal(t, "new", os.Getenv("DOTENV_TEST_NEW"))
}

func TestLoadMissingFile(t *testing.T) {
	t.Parallel()
	err := Load(filepath.Join(t.TempDir(), "nope.env"))
	require.ErrorIs(t, err, fs.ErrNotExist)
}
