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
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Load reads KEY=VALUE pairs from the named file into the process environment.
// Variables already set in the environment are left alone.
//
// The format is the usual .env one: blank lines and "#" comments are skipped,
// a leading "export " is ignored, and a value may be unquoted, 'single-quoted'
// (taken literally), or "double-quoted" (with \n, \t, \r, \", \\ and \$
// escapes). Quoted values may span lines. In unquoted values, a "#" preceded by
// whitespace starts a comment. $VAR and ${VAR} are expanded in unquoted and
// double-quoted values, preferring the process environment over earlier lines
// of the file.
//
// A missing file returns an error satisfying errors.Is(err, fs.ErrNotExist).
func Load(filename string) error {
	data, err := os.ReadFile(filepath.Clean(filename))
	if err != nil {
		return err
	}
	vars, err := parse(string(data), os.LookupEnv)
	if err != nil {
		return fmt.Errorf("[parse] %v: %w", filename, err)
	}
	for k, v := range vars {
		if _, ok := os.LookupEnv(k); ok {
			continue
		}
		err = os.Setenv(k, v)
		if err != nil {
			return fmt.Errorf("[Setenv] %v: %w", k, err)
		}
	}
	return nil
}

type parser struct {
	src  string
	line int
	env  func(string) (string, bool)
	vars map[string]string
}

func parse(src string, env func(string) (string, bool)) (map[string]string, error) {
	p := &parser{
		src:  strings.ReplaceAll(src, "\r\n", "\n"),
		line: 1,
		env:  env,
		vars: make(map[string]string),
	}
	for {
		p.skipBlankAndComments()
		if p.src == "" {
			return p.vars, nil
		}
		key, err := p.key()
		if err != nil {
			return nil, err
		}
		value, err := p.value()
		if err != nil {
			return nil, err
		}
		p.vars[key] = value
	}
}

func (p *parser) errorf(format string, args ...any) error {
	return fmt.Errorf("line %d: %s", p.line, fmt.Sprintf(format, args...))
}

// advance drops the first n bytes of the remaining source, counting newlines.
func (p *parser) advance(n int) {
	p.line += strings.Count(p.src[:n], "\n")
	p.src = p.src[n:]
}

func (p *parser) skipBlankAndComments() {
	for {
		p.advance(len(p.src) - len(strings.TrimLeft(p.src, " \t\n")))
		if !strings.HasPrefix(p.src, "#") {
			return
		}
		p.restOfLine()
	}
}

// restOfLine consumes and returns the remainder of the current line, including
// its newline, which is not part of the returned string.
func (p *parser) restOfLine() string {
	end := strings.IndexByte(p.src, '\n')
	if end < 0 {
		end = len(p.src)
	}
	s := p.src[:end]
	p.advance(min(end+1, len(p.src)))
	return s
}

func (p *parser) key() (string, error) {
	if after, ok := strings.CutPrefix(p.src, "export"); ok && (strings.HasPrefix(after, " ") || strings.HasPrefix(after, "\t")) {
		p.advance(len("export"))
		p.advance(len(p.src) - len(strings.TrimLeft(p.src, " \t")))
	}
	eq := strings.IndexAny(p.src, "=\n")
	if eq < 0 || p.src[eq] != '=' {
		return "", p.errorf("expected KEY=VALUE")
	}
	key := strings.TrimRight(p.src[:eq], " \t")
	if key == "" || strings.ContainsAny(key, " \t") {
		return "", p.errorf("invalid key %q", key)
	}
	p.advance(eq + 1)
	return key, nil
}

func (p *parser) value() (string, error) {
	p.advance(len(p.src) - len(strings.TrimLeft(p.src, " \t")))
	switch {
	case strings.HasPrefix(p.src, "'"):
		end := strings.IndexByte(p.src[1:], '\'')
		if end < 0 {
			return "", p.errorf("unterminated single-quoted value")
		}
		value := p.src[1 : end+1]
		p.advance(end + 2)
		return value, p.endOfQuotedValue()
	case strings.HasPrefix(p.src, `"`):
		end := closingDoubleQuote(p.src)
		if end < 0 {
			return "", p.errorf("unterminated double-quoted value")
		}
		value := p.expand(p.src[1:end], true)
		p.advance(end + 1)
		return value, p.endOfQuotedValue()
	default:
		raw := p.restOfLine()
		if strings.HasPrefix(raw, "#") {
			return "", nil
		}
		if i := strings.Index(raw, " #"); i >= 0 {
			raw = raw[:i]
		}
		if i := strings.Index(raw, "\t#"); i >= 0 {
			raw = raw[:i]
		}
		return p.expand(strings.TrimRight(raw, " \t"), false), nil
	}
}

// endOfQuotedValue checks that only whitespace or a comment follows a closing quote.
func (p *parser) endOfQuotedValue() error {
	rest := strings.TrimLeft(p.restOfLine(), " \t")
	if rest != "" && !strings.HasPrefix(rest, "#") {
		return p.errorf("unexpected %q after quoted value", rest)
	}
	return nil
}

// closingDoubleQuote returns the index of the unescaped '"' closing the one at s[0], or -1.
func closingDoubleQuote(s string) int {
	for i := 1; i < len(s); i++ {
		switch s[i] {
		case '\\':
			i++
		case '"':
			return i
		}
	}
	return -1
}

func (p *parser) lookup(name string) string {
	if v, ok := p.env(name); ok {
		return v
	}
	return p.vars[name]
}

// expand substitutes $VAR and ${VAR}, and, if escapes is set, handles backslash
// escapes in the same pass so that \$ yields a literal "$".
func (p *parser) expand(s string, escapes bool) string {
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case escapes && c == '\\' && i+1 < len(s):
			i++
			switch s[i] {
			case 'n':
				b.WriteByte('\n')
			case 't':
				b.WriteByte('\t')
			case 'r':
				b.WriteByte('\r')
			case '"', '\\', '$':
				b.WriteByte(s[i])
			default:
				b.WriteByte('\\')
				b.WriteByte(s[i])
			}
		case c == '$' && strings.HasPrefix(s[i+1:], "{"):
			end := strings.IndexByte(s[i+2:], '}')
			if end < 0 {
				b.WriteString(s[i:])
				return b.String()
			}
			b.WriteString(p.lookup(s[i+2 : i+2+end]))
			i += 2 + end
		case c == '$':
			n := 0
			for i+1+n < len(s) && isNameByte(s[i+1+n], n == 0) {
				n++
			}
			if n == 0 {
				b.WriteByte(c)
				continue
			}
			b.WriteString(p.lookup(s[i+1 : i+1+n]))
			i += n
		default:
			b.WriteByte(c)
		}
	}
	return b.String()
}

func isNameByte(c byte, first bool) bool {
	return c == '_' || ('a' <= c && c <= 'z') || ('A' <= c && c <= 'Z') || (!first && '0' <= c && c <= '9')
}
