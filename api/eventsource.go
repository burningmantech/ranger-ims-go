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

package api

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"sync/atomic"

	"github.com/burningmantech/ranger-ims-go/lib/eventsource"
)

//exhaustruct:optional
type IMSEventData struct {
	EventID int32  `json:"event_id,omitzero"`
	Comment string `json:"comment,omitzero"`

	// Exactly one of IncidentNumber, FieldReportNumber, VisitNumber,
	// or InitialEvent must be set, as this indicates the type of IMS SSE.

	IncidentNumber    int32 `json:"incident_number,omitzero"`
	FieldReportNumber int32 `json:"field_report_number,omitzero"`
	VisitNumber       int32 `json:"visit_number,omitzero"`
	InitialEvent      bool  `json:"initial_event,omitzero"`
}

type IMSEvent struct {
	EventID   int64
	EventData IMSEventData
}

func (e IMSEvent) toSSE() eventsource.Event {
	return eventsource.Event{
		ID:    strconv.FormatInt(e.EventID, 10),
		Event: e.eventName(),
		Data:  e.data(),
	}
}

func (e IMSEvent) eventName() string {
	if e.EventData.IncidentNumber > 0 {
		return "Incident"
	}
	if e.EventData.FieldReportNumber > 0 {
		return "FieldReport"
	}
	if e.EventData.VisitNumber > 0 {
		return "Visit"
	}
	if e.EventData.InitialEvent {
		return "InitialEvent"
	}
	return "UnknownEvent"
}

func (e IMSEvent) data() string {
	b, err := json.Marshal(e.EventData)
	if err != nil {
		slog.Error("Error converting IMSEvent to JSON", "EventData", e.EventData, "err", err)
	}
	return string(b)
}

type EventSourcerer struct {
	Server    *eventsource.Server
	IdCounter atomic.Int64
}

func NewEventSourcerer() *EventSourcerer {
	return &EventSourcerer{
		Server:    eventsource.NewServer(eventsource.DefaultBufferSize),
		IdCounter: atomic.Int64{},
	}
}

// Handler streams IMS events, starting with an InitialEvent that tells the
// client the most recent event ID.
func (es *EventSourcerer) Handler() http.HandlerFunc {
	return es.Server.Handler(func() eventsource.Event {
		return IMSEvent{
			EventID: es.IdCounter.Load(),
			EventData: IMSEventData{
				InitialEvent: true,
				Comment:      "The most recent SSE ID is provided in this message",
			},
		}.toSSE()
	})
}

func (es *EventSourcerer) publish(e IMSEvent) {
	es.Server.Publish(e.toSSE())
}

func (es *EventSourcerer) notifyFieldReportUpdate(eventID int32, frNumber int32) {
	if frNumber == 0 {
		return
	}
	es.publish(IMSEvent{
		EventID: es.IdCounter.Add(1),
		EventData: IMSEventData{
			EventID:           eventID,
			FieldReportNumber: frNumber,
		},
	})
}

func (es *EventSourcerer) notifyIncidentUpdate(eventID int32, incidentNumber int32) {
	if incidentNumber == 0 {
		return
	}
	es.publish(IMSEvent{
		EventID: es.IdCounter.Add(1),
		EventData: IMSEventData{
			EventID:        eventID,
			IncidentNumber: incidentNumber,
		},
	})
}

func (es *EventSourcerer) notifyIncidentUpdates(eventID int32, incident1, incident2 int32) {
	es.notifyIncidentUpdate(eventID, incident1)
	if incident2 != incident1 {
		es.notifyIncidentUpdate(eventID, incident2)
	}
}

func (es *EventSourcerer) notifyVisitUpdate(eventID int32, visitNumber int32) {
	if visitNumber == 0 {
		return
	}
	es.publish(IMSEvent{
		EventID: es.IdCounter.Add(1),
		EventData: IMSEventData{
			EventID:     eventID,
			VisitNumber: visitNumber,
		},
	})
}
