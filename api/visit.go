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
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/burningmantech/ranger-ims-go/directory"
	imsjson "github.com/burningmantech/ranger-ims-go/json"
	"github.com/burningmantech/ranger-ims-go/lib/authz"
	"github.com/burningmantech/ranger-ims-go/lib/conv"
	"github.com/burningmantech/ranger-ims-go/lib/herr"
	"github.com/burningmantech/ranger-ims-go/store"
	"github.com/burningmantech/ranger-ims-go/store/imsdb"
	"github.com/go-sql-driver/mysql"
	"golang.org/x/sync/errgroup"
)

// GetVisits lists an Event's Visits, slimmed down to what the Visits table
// shows. It takes listFilter's "number" filter, but not its search.
type GetVisits struct {
	imsDBQ    *store.DBQ
	userStore *directory.UserStore
	imsAdmins []string
}

func (action GetVisits) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	resp, errHTTP := action.getVisits(req)
	if errHTTP != nil {
		errHTTP.From("[getVisits]").WriteResponse(w)
		return
	}
	mustWriteJSON(w, req, resp)
}

func (action GetVisits) getVisits(req *http.Request) (imsjson.VisitListItems, *herr.HTTPError) {
	resp := make(imsjson.VisitListItems, 0)
	event, _, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return resp, errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&authz.EventReadVisits == 0 {
		return nil, herr.Forbidden("The requestor does not have EventReadVisits permission", nil)
	}
	filter, errHTTP := parseListFilter(req)
	if errHTTP != nil {
		return nil, errHTTP.From("[parseListFilter]")
	}
	// Everything the Visits table searches is in the list items themselves,
	// so that page still searches on the client.
	if filter.match != nil {
		return nil, herr.BadRequest("The Visits list doesn't support the 'q' parameter", nil)
	}

	if filter.hasNumber {
		storedRow, entries, errHTTP := fetchVisit(req.Context(), action.imsDBQ, event.ID, filter.number)
		if errHTTP != nil {
			return nil, errHTTP.From("[fetchVisit]")
		}
		return append(resp, visitToListItem(storedRow.Visit, entries, event)), nil
	}

	group, groupCtx := errgroup.WithContext(req.Context())

	entriesByVisit := make(map[int32][]imsdb.ReportEntry)
	group.Go(func() error {
		// The Visits list shows no entry text, only when the last entry came.
		headers, err := action.imsDBQ.Visits_EntryHeaders(groupCtx, action.imsDBQ, event.ID)
		if err != nil {
			return herr.InternalServerError("Failed to fetch Visit Report Entries", err).From("[Visits_EntryHeaders]")
		}
		for _, row := range headers {
			entriesByVisit[row.VisitNumber] = append(
				entriesByVisit[row.VisitNumber],
				imsdb.ReportEntry{
					ID:                       0,
					Author:                   "",
					Text:                     "",
					Created:                  row.Created,
					Generated:                false,
					Stricken:                 false,
					AttachedFile:             sql.NullString{},
					AttachedFileOriginalName: sql.NullString{},
					AttachedFileMediaType:    sql.NullString{},
				},
			)
		}
		return nil
	})

	var visitsRows []imsdb.VisitsRow
	group.Go(func() error {
		var err error
		visitsRows, err = action.imsDBQ.Visits(groupCtx, action.imsDBQ, event.ID)
		if err != nil {
			return herr.InternalServerError("Failed to fetch Visits", err).From("[Visits]")
		}
		return nil
	})
	err := group.Wait()
	if err != nil {
		return resp, herr.AsHTTPError(err)
	}

	for _, r := range visitsRows {
		resp = append(resp, visitToListItem(r.Visit, entriesByVisit[r.Visit.Number], event))
	}

	return resp, nil
}

// visitToListItem slims a Visit down for the Visits list.
func visitToListItem(v imsdb.Visit, entries []imsdb.ReportEntry, event imsdb.Event) imsjson.VisitListItem {
	preferredName := conv.SqlToString(v.GuestPreferredName)
	var legalName *string
	if preferredName == nil || *preferredName == "" {
		legalName = conv.SqlToString(v.GuestLegalName)
	}
	return imsjson.VisitListItem{
		Event:              event.Name,
		EventID:            event.ID,
		Number:             v.Number,
		Created:            conv.FloatToTime(v.Created),
		LastModified:       lastModified(v.Created, entries),
		Incident:           conv.SqlToInt32(v.IncidentNumber),
		Junk:               v.Junk,
		GuestPreferredName: preferredName,
		GuestLegalName:     legalName,
		ArrivalTime:        conv.NullFloatToTimePtr(v.ArrivalTime),
		DepartureTime:      conv.NullFloatToTimePtr(v.DepartureTime),
		ResourceSitter:     conv.SqlToString(v.ResourceSitter),
		ResourceBedID:      conv.SqlToString(v.ResourceBedID),
	}
}

type GetVisit struct {
	imsDBQ             *store.DBQ
	userStore          *directory.UserStore
	imsAdmins          []string
	attachmentsEnabled bool
}

func (action GetVisit) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	resp, errHTTP := action.getVisit(req)
	if errHTTP != nil {
		errHTTP.From("[getVisit]").WriteResponse(w)
		return
	}
	mustWriteJSON(w, req, resp)
}

func (action GetVisit) getVisit(req *http.Request) (imsjson.Visit, *herr.HTTPError) {
	var resp imsjson.Visit

	event, _, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return resp, errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&authz.EventReadVisits == 0 {
		return resp, herr.Forbidden("The requestor does not have EventReadVisits permission on this Event", nil)
	}
	ctx := req.Context()

	visitNumber, err := conv.ParseInt32(req.PathValue("visitNumber"))
	if err != nil {
		return resp, herr.BadRequest("Failed to parse visit number", err)
	}

	storedRow, reportEntries, errHTTP := fetchVisit(ctx, action.imsDBQ, event.ID, visitNumber)
	if errHTTP != nil {
		return resp, errHTTP.From("[fetchVisit]")
	}

	rangersRows, err := action.imsDBQ.Visit_Rangers(ctx, action.imsDBQ, imsdb.Visit_RangersParams{
		Event:       event.ID,
		VisitNumber: visitNumber,
	})
	if err != nil {
		return resp, herr.InternalServerError("Failed to fetch rangers", err)
	}
	rangers := make([]imsdb.VisitRanger, len(rangersRows))
	for i, row := range rangersRows {
		rangers[i] = row.VisitRanger
	}

	resp, errHTTP = visitToJSON(storedRow, rangers, reportEntries, event, action.attachmentsEnabled)
	if errHTTP != nil {
		return resp, errHTTP.From("[visitToJSON]")
	}
	return resp, nil
}

func fetchVisit(ctx context.Context, imsDBQ *store.DBQ, eventID, visitNumber int32) (
	imsdb.VisitRow, []imsdb.ReportEntry, *herr.HTTPError,
) {
	var empty imsdb.VisitRow
	var reportEntries []imsdb.ReportEntry
	visitRow, err := imsDBQ.Visit(ctx, imsDBQ,
		imsdb.VisitParams{
			Event:  eventID,
			Number: visitNumber,
		},
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return empty, nil, herr.NotFound("Visit not found", err).From("[Visit]")
		}
		return empty, nil, herr.InternalServerError("Failed to fetch Visit", err).From("[Visit]")
	}
	reportEntryRows, err := imsDBQ.Visit_ReportEntries(ctx, imsDBQ,
		imsdb.Visit_ReportEntriesParams{
			Event:       eventID,
			VisitNumber: visitNumber,
		},
	)
	if err != nil {
		return empty, nil, herr.InternalServerError("Failed to fetch report entries", err).From("[Visit_ReportEntries]")
	}
	for _, rer := range reportEntryRows {
		reportEntries = append(reportEntries, rer.ReportEntry)
	}
	return visitRow, reportEntries, nil
}

func visitToJSON(storedRow imsdb.VisitRow, visitRangers []imsdb.VisitRanger,
	reportEntries []imsdb.ReportEntry, event imsdb.Event, attachmentsEnabled bool,
) (imsjson.Visit, *herr.HTTPError) {
	var resp imsjson.Visit
	resultEntries := make([]imsjson.ReportEntry, len(reportEntries))
	for i, re := range reportEntries {
		resultEntries[i] = reportEntryToJSON(re, attachmentsEnabled)
	}

	rangersJson := make([]imsjson.VisitRanger, len(visitRangers))
	for i, ir := range visitRangers {
		rangersJson[i] = imsjson.VisitRanger{
			Handle: ir.RangerHandle,
			Role:   conv.SqlToString(ir.Role),
		}
	}

	lastModified := conv.FloatToTime(storedRow.Visit.Created)
	for _, re := range resultEntries {
		if re.Created.After(lastModified) {
			lastModified = re.Created
		}
	}
	resp = imsjson.Visit{
		Event:        event.Name,
		EventID:      event.ID,
		Number:       storedRow.Visit.Number,
		Created:      conv.FloatToTime(storedRow.Visit.Created),
		LastModified: lastModified,
		Version:      storedRow.Visit.Version,
		Incident:     conv.SqlToInt32(storedRow.Visit.IncidentNumber),
		Junk:         &storedRow.Visit.Junk,

		GuestPreferredName:   conv.SqlToString(storedRow.Visit.GuestPreferredName),
		GuestLegalName:       conv.SqlToString(storedRow.Visit.GuestLegalName),
		GuestDescription:     conv.SqlToString(storedRow.Visit.GuestDescription),
		GuestActionPlan:      conv.SqlToString(storedRow.Visit.GuestActionPlan),
		ResourceBedID:        conv.SqlToString(storedRow.Visit.ResourceBedID),
		GuestCampName:        conv.SqlToString(storedRow.Visit.GuestCampName),
		GuestCampAddress:     conv.SqlToString(storedRow.Visit.GuestCampAddress),
		GuestCampDescription: conv.SqlToString(storedRow.Visit.GuestCampDescription),
		GuestCampContacts:    conv.SqlToString(storedRow.Visit.GuestCampContacts),
		ResourceSitter:       conv.SqlToString(storedRow.Visit.ResourceSitter),

		ArrivalTime:       conv.NullFloatToTimePtr(storedRow.Visit.ArrivalTime),
		ArrivalMethod:     conv.SqlToString(storedRow.Visit.ArrivalMethod),
		ArrivalState:      conv.SqlToString(storedRow.Visit.ArrivalState),
		ArrivalReason:     conv.SqlToString(storedRow.Visit.ArrivalReason),
		ArrivalBelongings: conv.SqlToString(storedRow.Visit.ArrivalBelongings),

		DepartureTime:   conv.NullFloatToTimePtr(storedRow.Visit.DepartureTime),
		DepartureMethod: conv.SqlToString(storedRow.Visit.DepartureMethod),
		DepartureState:  conv.SqlToString(storedRow.Visit.DepartureState),

		ResourceRest:    conv.SqlToString(storedRow.Visit.ResourceRest),
		ResourceClothes: conv.SqlToString(storedRow.Visit.ResourceClothes),
		ResourcePogs:    conv.SqlToString(storedRow.Visit.ResourcePogs),
		ResourceFoodBev: conv.SqlToString(storedRow.Visit.ResourceFoodBev),
		ResourceOther:   conv.SqlToString(storedRow.Visit.ResourceOther),

		Rangers:       &rangersJson,
		ReportEntries: resultEntries,
	}
	return resp, nil
}

type NewVisit struct {
	imsDBQ    *store.DBQ
	userStore *directory.UserStore
	es        *EventSourcerer
	imsAdmins []string
	timeZone  *time.Location
}

func (action NewVisit) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	number, location, errHTTP := action.newVisit(req)
	if errHTTP != nil {
		errHTTP.From("[newVisit]").WriteResponse(w)
		return
	}

	w.Header().Set("IMS-Visit-Number", strconv.Itoa(int(number)))
	w.Header().Set("Location", location)
	herr.WriteCreatedResponse(w, http.StatusText(http.StatusCreated))
}
func (action NewVisit) newVisit(req *http.Request) (visitNumber int32, location string, errHTTP *herr.HTTPError) {
	event, jwtCtx, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&authz.EventWriteVisits == 0 {
		return 0, "", herr.Forbidden("The requestor does not have EventWriteVisits permission on this Event", nil)
	}
	ctx := req.Context()
	newVisit, errHTTP := readBodyAs[imsjson.Visit](req)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[readBodyAs]")
	}
	errHTTP = checkVisitIncidentPermission(newVisit, eventPermissions)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[checkVisitIncidentPermission]")
	}

	author := jwtCtx.Claims.RangerHandle()

	// Checked before the insert below, so that a request that's going to be
	// refused doesn't leave an empty Visit behind. Building the update against
	// a blank Visit is what checks the request's own arrival and departure times.
	errHTTP = validateVisitEdit(newVisit)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[validateVisitEdit]")
	}
	_, _, errHTTP = buildVisitUpdate(imsdb.Visit{}, newVisit, event.NormalizeAddresses, action.timeZone)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[buildVisitUpdate]")
	}

	// First create the visit, to lock in the visit number reservation.
	// The number allocation can race a concurrent creator; see newIncident.
	now := conv.TimeToFloat(time.Now())
	var newVisitNumber int32
	for attempt := 1; ; attempt++ {
		var err error
		newVisitNumber, err = action.imsDBQ.NextVisitNumber(ctx, action.imsDBQ, event.ID)
		if err != nil {
			return 0, "", herr.InternalServerError("Failed to find next Visit number", err).From("[NextVisitNumber]")
		}
		_, err = action.imsDBQ.CreateVisit(ctx, action.imsDBQ, imsdb.CreateVisitParams{
			Event:   event.ID,
			Number:  newVisitNumber,
			Created: now,
		})
		if err == nil {
			break
		}
		if !isDuplicateKeyError(err) {
			return 0, "", herr.InternalServerError("Failed to create visit", err).From("[CreateVisit]")
		}
		if attempt == maxNumberAllocAttempts {
			return 0, "", herr.Conflict("Visits are being created concurrently. Please try again.", err).From("[CreateVisit]")
		}
	}
	newVisit.EventID = event.ID
	newVisit.Event = event.Name
	newVisit.Number = newVisitNumber

	errHTTP = updateVisit(ctx, action.imsDBQ, action.es, newVisit, author, event.NormalizeAddresses, action.timeZone)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[updateVisit]")
	}

	return newVisit.Number, fmt.Sprintf("/ims/api/events/%v/visits/%d", event.Name, newVisit.Number), nil
}

// checkVisitIncidentPermission rejects a request that sets or clears the Visit's
// Incident unless the requestor may also write Incidents, since attaching or
// detaching a Visit changes the Incident too.
func checkVisitIncidentPermission(v imsjson.Visit, eventPermissions authz.EventPermissionMask) *herr.HTTPError {
	if v.Incident != nil && eventPermissions&authz.EventWriteIncidents == 0 {
		return herr.Forbidden("The requestor does not have EventWriteIncidents permission, which is needed to change a Visit's Incident", nil)
	}
	return nil
}

// validateVisitEdit checks that the edit's text fits the VISIT table's columns.
func validateVisitEdit(v imsjson.Visit) *herr.HTTPError {
	return cmp.Or(
		tooLong(v.GuestPreferredName, "guest preferred name", 128),
		tooLong(v.GuestLegalName, "guest legal name", 128),
		tooLong(v.GuestDescription, "guest description", 256),
		tooLong(v.GuestActionPlan, "guest action plan", 512),
		tooLong(v.GuestCampName, "guest camp name", 256),
		tooLong(v.GuestCampAddress, "guest camp address", 256),
		tooLong(v.GuestCampDescription, "guest camp description", 256),
		tooLong(v.GuestCampContacts, "guest camp contacts", 512),
		tooLong(v.ArrivalMethod, "arrival method", 256),
		tooLong(v.ArrivalState, "arrival state", 256),
		tooLong(v.ArrivalReason, "arrival reason", 256),
		tooLong(v.ArrivalBelongings, "arrival belongings", 256),
		tooLong(v.DepartureMethod, "departure method", 256),
		tooLong(v.DepartureState, "departure state", 256),
		tooLong(v.ResourceSitter, "sitter", 256),
		tooLong(v.ResourceBedID, "bed ID", 64),
		tooLong(v.ResourceRest, "rest", 256),
		tooLong(v.ResourceClothes, "clothes", 256),
		tooLong(v.ResourcePogs, "pogs", 256),
		tooLong(v.ResourceFoodBev, "food and beverage", 256),
		tooLong(v.ResourceOther, "other resources", 256),
	)
}

func updateVisit(ctx context.Context, imsDBQ *store.DBQ, es *EventSourcerer, newVisit imsjson.Visit, author string,
	normalizeAddresses bool, timeZone *time.Location,
) *herr.HTTPError {
	errHTTP := validateVisitEdit(newVisit)
	if errHTTP != nil {
		return errHTTP.From("[validateVisitEdit]")
	}
	for range maxCASAttempts {
		conflict, errHTTP := retryOnDeadlock(func() (bool, *herr.HTTPError) {
			return updateVisitAttempt(ctx, imsDBQ, es, newVisit, author, normalizeAddresses, timeZone)
		})
		if errHTTP != nil {
			return errHTTP.From("[updateVisitAttempt]")
		}
		if !conflict {
			return nil
		}
	}
	return herr.Conflict("The visit is being modified concurrently. Please try again.", nil)
}

func updateVisitAttempt(ctx context.Context, imsDBQ *store.DBQ, es *EventSourcerer, newVisit imsjson.Visit, author string,
	normalizeAddresses bool, timeZone *time.Location,
) (conflict bool, errHTTP *herr.HTTPError) {
	storedVisitRow, err := imsDBQ.Visit(ctx, imsDBQ,
		imsdb.VisitParams{
			Event:  newVisit.EventID,
			Number: newVisit.Number,
		},
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, herr.NotFound("Visit not found", err).From("[Visit]")
		}
		return false, herr.InternalServerError("Failed to fetch visit", err).From("[Visit]")
	}
	storedVisit := storedVisitRow.Visit

	txn, err := imsDBQ.Begin()
	if err != nil {
		return false, herr.InternalServerError("Failed to start transaction", err).From("[Begin]")
	}
	defer rollback(txn)

	update, logs, errHTTP := buildVisitUpdate(storedVisit, newVisit, normalizeAddresses, timeZone)
	if errHTTP != nil {
		return false, errHTTP.From("[buildVisitUpdate]")
	}

	// A request that only appends report entries is applied without the
	// guarded update below; see updateIncidentAttempt.
	if len(logs) > 0 {
		// The version-guarded update is the concurrency gate; see updateIncidentAttempt.
		rows, err := imsDBQ.UpdateVisit(ctx, txn, update)
		if err != nil {
			const mySQLErNoReferencedRow2 = 1452
			mysqlErr, ok := errors.AsType[*mysql.MySQLError](err)
			if ok && mysqlErr.Number == mySQLErNoReferencedRow2 {
				// This is probably the source of the error, because there are no other foreign
				// keys updates within this function.
				return false, herr.NotFound("No such Incident", err).From("[UpdateVisit]")
			}
			return false, herr.InternalServerError("Failed to update visit", err).From("[UpdateVisit]")
		}
		if rows == 0 {
			// Stale version or vanished row; re-read to tell which.
			_, err = imsDBQ.VisitVersion(ctx, imsDBQ, imsdb.VisitVersionParams{
				Event:  newVisit.EventID,
				Number: newVisit.Number,
			})
			if err != nil {
				if errors.Is(err, sql.ErrNoRows) {
					return false, herr.NotFound("Visit not found", err).From("[VisitVersion]")
				}
				return false, herr.InternalServerError("Failed to fetch visit", err).From("[VisitVersion]")
			}
			return true, nil
		}
	}

	errHTTP = addChangeReportEntries(ctx, imsDBQ, txn, newVisit.EventID, newVisit.Number, author,
		logs, newVisit.ReportEntries, addVisitReportEntry)
	if errHTTP != nil {
		return false, errHTTP.From("[addChangeReportEntries]")
	}

	err = txn.Commit()
	if err != nil {
		return false, herr.InternalServerError("Failed to commit transaction", err).From("[Commit]")
	}

	es.notifyVisitUpdate(storedVisit.Event, storedVisit.Number)
	es.notifyIncidentUpdates(storedVisit.Event, storedVisit.IncidentNumber.Int32, update.IncidentNumber.Int32)

	return false, nil
}

// visitTimeLogValue renders an arrival or departure time for the change log. A
// client clears one of these by sending the zero time, which must not reach the
// log as a date in the year 1.
func visitTimeLogValue(t *time.Time, timeZone *time.Location) string {
	if t == nil || t.IsZero() {
		return "(cleared)"
	}
	return logTime(*t, timeZone)
}

// logTime renders a time for a change log entry, in the zone the web UI shows
// times in, e.g. "2026-08-30 18:00:00 PDT".
func logTime(t time.Time, timeZone *time.Location) string {
	return t.In(timeZone).Format("2006-01-02 15:04:05 MST")
}

// buildVisitUpdate merges the client-provided fields of newVisit over the
// stored Visit, returning the update parameters along with change-log lines
// describing each modified field. It rejects updates that would put the
// arrival time after the departure time.
func buildVisitUpdate(stored imsdb.Visit, newVisit imsjson.Visit, normalizeAddresses bool,
	timeZone *time.Location,
) (imsdb.UpdateVisitParams, []string, *herr.HTTPError) {
	update := imsdb.UpdateVisitParams{
		Event:                stored.Event,
		Number:               stored.Number,
		Version:              stored.Version,
		IncidentNumber:       stored.IncidentNumber,
		GuestPreferredName:   stored.GuestPreferredName,
		GuestLegalName:       stored.GuestLegalName,
		GuestDescription:     stored.GuestDescription,
		GuestActionPlan:      stored.GuestActionPlan,
		ResourceBedID:        stored.ResourceBedID,
		GuestCampName:        stored.GuestCampName,
		GuestCampAddress:     stored.GuestCampAddress,
		GuestCampDescription: stored.GuestCampDescription,
		GuestCampContacts:    stored.GuestCampContacts,
		ResourceSitter:       stored.ResourceSitter,
		ArrivalTime:          stored.ArrivalTime,
		ArrivalMethod:        stored.ArrivalMethod,
		ArrivalState:         stored.ArrivalState,
		ArrivalReason:        stored.ArrivalReason,
		ArrivalBelongings:    stored.ArrivalBelongings,
		DepartureTime:        stored.DepartureTime,
		DepartureMethod:      stored.DepartureMethod,
		DepartureState:       stored.DepartureState,
		ResourceRest:         stored.ResourceRest,
		ResourceClothes:      stored.ResourceClothes,
		ResourcePogs:         stored.ResourcePogs,
		ResourceFoodBev:      stored.ResourceFoodBev,
		ResourceOther:        stored.ResourceOther,
		Junk:                 stored.Junk,
	}

	var logs []string

	if newVisit.Incident != nil {
		newIncNum := sql.NullInt32{
			Int32: *newVisit.Incident,
			// Nonpositive numbers unassign the Visit from the Incident
			Valid: *newVisit.Incident > 0,
		}
		update.IncidentNumber = newIncNum
		if newIncNum.Valid {
			logs = append(logs, fmt.Sprintf("Changed incident number: %v", *newVisit.Incident))
		} else {
			logs = append(logs, "Changed incident number: (unassigned)")
		}
	}

	applyStringChange(&update.GuestPreferredName, newVisit.GuestPreferredName, "GuestPreferredName", &logs)
	applyStringChange(&update.GuestLegalName, newVisit.GuestLegalName, "GuestLegalName", &logs)
	applyStringChange(&update.GuestDescription, newVisit.GuestDescription, "GuestDescription", &logs)
	applyStringChange(&update.GuestActionPlan, newVisit.GuestActionPlan, "GuestActionPlan", &logs)
	applyStringChange(&update.ResourceBedID, newVisit.ResourceBedID, "ResourceBedID", &logs)
	applyStringChange(&update.GuestCampName, newVisit.GuestCampName, "GuestCampName", &logs)
	applyStringChange(&update.GuestCampAddress, normalizedAddress(newVisit.GuestCampAddress, normalizeAddresses), "GuestCampAddress", &logs)
	applyStringChange(&update.GuestCampDescription, newVisit.GuestCampDescription, "GuestCampDescription", &logs)
	applyStringChange(&update.GuestCampContacts, newVisit.GuestCampContacts, "GuestCampContacts", &logs)
	applyStringChange(&update.ResourceSitter, newVisit.ResourceSitter, "ResourceSitter", &logs)

	if newVisit.ArrivalTime != nil {
		update.ArrivalTime = conv.TimeToNullFloat(*newVisit.ArrivalTime)
		logs = append(logs, fmt.Sprintf("Changed ArrivalTime: %v", visitTimeLogValue(newVisit.ArrivalTime, timeZone)))
	}
	applyStringChange(&update.ArrivalMethod, newVisit.ArrivalMethod, "ArrivalMethod", &logs)
	applyStringChange(&update.ArrivalState, newVisit.ArrivalState, "ArrivalState", &logs)
	applyStringChange(&update.ArrivalReason, newVisit.ArrivalReason, "ArrivalReason", &logs)
	applyStringChange(&update.ArrivalBelongings, newVisit.ArrivalBelongings, "ArrivalBelongings", &logs)

	if newVisit.DepartureTime != nil {
		update.DepartureTime = conv.TimeToNullFloat(*newVisit.DepartureTime)
		logs = append(logs, fmt.Sprintf("Changed DepartureTime: %v", visitTimeLogValue(newVisit.DepartureTime, timeZone)))
	}

	// Both times are applied before this check, so that a request setting arrival
	// and departure together is judged on the pair it asked for. Checking each one
	// as it was applied rejected such a request whenever the new arrival time was
	// after the *stored* departure time, even when the new departure time it came
	// with was later still.
	if update.ArrivalTime.Valid && update.DepartureTime.Valid && update.DepartureTime.Float64 < update.ArrivalTime.Float64 {
		// Name the end of the visit the request actually moved. When it moved
		// both, the departure is the one to complain about, since it's the one
		// that ends up earlier than it may be.
		msg := "Departure time cannot be before arrival time"
		if newVisit.DepartureTime == nil {
			msg = "Arrival time cannot be after departure time"
		}
		return update, nil, herr.BadRequest(msg, nil)
	}
	applyStringChange(&update.DepartureMethod, newVisit.DepartureMethod, "DepartureMethod", &logs)
	applyStringChange(&update.DepartureState, newVisit.DepartureState, "DepartureState", &logs)

	applyStringChange(&update.ResourceRest, newVisit.ResourceRest, "ResourceRest", &logs)
	applyStringChange(&update.ResourceClothes, newVisit.ResourceClothes, "ResourceClothes", &logs)
	applyStringChange(&update.ResourcePogs, newVisit.ResourcePogs, "ResourcePogs", &logs)
	applyStringChange(&update.ResourceFoodBev, newVisit.ResourceFoodBev, "ResourceFoodBev", &logs)
	applyStringChange(&update.ResourceOther, newVisit.ResourceOther, "ResourceOther", &logs)
	applyJunkChange(&update.Junk, newVisit.Junk, &logs)

	return update, logs, nil
}

type EditVisit struct {
	imsDBQ    *store.DBQ
	userStore *directory.UserStore
	es        *EventSourcerer
	imsAdmins []string
	timeZone  *time.Location
}

func (action EditVisit) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	errHTTP := action.editVisit(req)
	if errHTTP != nil {
		errHTTP.From("[editVisit]").WriteResponse(w)
		return
	}
	herr.WriteNoContentResponse(w, "Success")
}

func (action EditVisit) editVisit(req *http.Request) *herr.HTTPError {
	event, jwtCtx, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&authz.EventWriteVisits == 0 {
		return herr.Forbidden("The requestor does not have EventWriteVisits permission for this Event", nil)
	}
	ctx := req.Context()

	visitNumber, err := conv.ParseInt32(req.PathValue("visitNumber"))
	if err != nil {
		return herr.BadRequest("Invalid Visit Number", err).From("[ParseInt32]")
	}
	newVisit, errHTTP := readBodyAs[imsjson.Visit](req)
	if errHTTP != nil {
		return errHTTP.From("[readBodyAs]")
	}
	errHTTP = checkVisitIncidentPermission(newVisit, eventPermissions)
	if errHTTP != nil {
		return errHTTP.From("[checkVisitIncidentPermission]")
	}
	newVisit.Event = event.Name
	newVisit.EventID = event.ID
	newVisit.Number = visitNumber

	author := jwtCtx.Claims.RangerHandle()

	errHTTP = updateVisit(ctx, action.imsDBQ, action.es, newVisit, author, event.NormalizeAddresses, action.timeZone)
	if errHTTP != nil {
		return errHTTP.From("[updateVisit]")
	}

	return nil
}
