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

// Package eventsource is a minimal Server-Sent Events broadcaster: every
// published event goes to every connected subscriber.
package eventsource

import (
	"io"
	"net/http"
	"strings"
	"sync"
)

// DefaultBufferSize is how many events a subscriber may fall behind before
// it's disconnected.
const DefaultBufferSize = 128

type Event struct {
	ID    string
	Event string
	Data  string
}

//exhaustruct:optional
type Server struct {
	bufferSize int

	mu     sync.Mutex
	subs   map[chan Event]struct{}
	closed bool
}

func NewServer(bufferSize int) *Server {
	return &Server{
		bufferSize: bufferSize,
		subs:       make(map[chan Event]struct{}),
	}
}

// Publish sends ev to every subscriber. A subscriber whose buffer is full is
// dropped rather than allowed to block the publisher; its browser's
// EventSource will reconnect.
func (s *Server) Publish(ev Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for ch := range s.subs {
		select {
		case ch <- ev:
		default:
			delete(s.subs, ch)
			close(ch)
		}
	}
}

// Close disconnects every subscriber and refuses new ones.
func (s *Server) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	for ch := range s.subs {
		delete(s.subs, ch)
		close(ch)
	}
}

// Handler streams published events to the client. If initial is non-nil, its
// result is sent first. It's called after the client has subscribed, so no
// event published after it is computed can be missed.
func (s *Server) Handler(initial func() Event) http.HandlerFunc {
	return func(w http.ResponseWriter, req *http.Request) {
		ch, ok := s.subscribe()
		if !ok {
			http.Error(w, "Server is shutting down", http.StatusServiceUnavailable)
			return
		}
		defer s.unsubscribe(ch)

		h := w.Header()
		h.Set("Content-Type", "text/event-stream; charset=utf-8")
		h.Set("Cache-Control", "no-cache, no-store, must-revalidate")
		h.Set("Connection", "keep-alive")
		w.WriteHeader(http.StatusOK)
		rc := http.NewResponseController(w)

		if initial != nil {
			if write(w, initial()) != nil {
				return
			}
		}
		if rc.Flush() != nil {
			return
		}
		for {
			select {
			case <-req.Context().Done():
				return
			case ev, open := <-ch:
				if !open {
					return
				}
				if write(w, ev) != nil || rc.Flush() != nil {
					return
				}
			}
		}
	}
}

func (s *Server) subscribe() (chan Event, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil, false
	}
	ch := make(chan Event, s.bufferSize)
	s.subs[ch] = struct{}{}
	return ch, true
}

func (s *Server) unsubscribe(ch chan Event) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.subs[ch]; ok {
		delete(s.subs, ch)
		close(ch)
	}
}

func write(w io.Writer, ev Event) error {
	var b strings.Builder
	writeField(&b, "id", ev.ID, false)
	writeField(&b, "event", ev.Event, false)
	writeField(&b, "data", ev.Data, true)
	b.WriteString("\n")
	_, err := io.WriteString(w, b.String())
	return err
}

// writeField writes one "name: value" line per line of value, since a
// newline can't appear inside an SSE field.
func writeField(b *strings.Builder, name, value string, required bool) {
	if value == "" && !required {
		return
	}
	for line := range strings.SplitSeq(value, "\n") {
		b.WriteString(name)
		b.WriteString(": ")
		b.WriteString(line)
		b.WriteString("\n")
	}
}
