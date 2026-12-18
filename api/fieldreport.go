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
	"log/slog"
	"net/http"
	"slices"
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
)

// GetFieldReports lists an Event's Field Reports, slimmed down to what the
// Field Reports table shows. See listFilter for the optional filters it takes.
type GetFieldReports struct {
	imsDBQ    *store.DBQ
	userStore *directory.UserStore
	imsAdmins []string
}

func (action GetFieldReports) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	resp, errHTTP := action.getFieldReports(req)
	if errHTTP != nil {
		errHTTP.From("[getFieldReports]").WriteResponse(w)
		return
	}
	mustWriteJSON(w, req, resp)
}
func (action GetFieldReports) getFieldReports(req *http.Request) (imsjson.FieldReportListItems, *herr.HTTPError) {
	resp := make(imsjson.FieldReportListItems, 0)
	event, jwtCtx, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return resp, errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&(authz.EventReadAllFieldReports|authz.EventReadOwnFieldReports) == 0 {
		return resp, herr.Forbidden("The requestor does not have permission to read Field Reports on this Event", nil)
	}
	// i.e. the user has EventReadOwnFieldReports, but not EventReadAllFieldReports
	limitedAccess := eventPermissions&authz.EventReadAllFieldReports == 0

	filter, errHTTP := parseListFilter(req)
	if errHTTP != nil {
		return resp, errHTTP.From("[parseListFilter]")
	}

	handle := jwtCtx.Claims.RangerHandle()
	// Without a number or a search, the list needs only a little of what's
	// in the entries, so it fetches that instead of the entries themselves.
	slim := !filter.hasNumber && filter.match == nil
	var storedFRs []imsdb.FieldReport
	entriesByFR := make(map[int32][]imsdb.ReportEntry)
	var info fieldReportListInfo
	if filter.hasNumber {
		fr, entries, errHTTP := fetchFieldReport(req.Context(), action.imsDBQ, event.ID, filter.number)
		if errHTTP != nil {
			return resp, errHTTP.From("[fetchFieldReport]")
		}
		storedFRs = []imsdb.FieldReport{fr}
		entriesByFR[fr.Number] = entries
	} else {
		if slim {
			info, errHTTP = action.fetchListInfo(req.Context(), event.ID, limitedAccess, handle)
		} else {
			// A search looks through every entry's text.
			errHTTP = action.fetchAllEntries(req.Context(), event.ID, entriesByFR)
		}
		if errHTTP != nil {
			return resp, errHTTP.From("[fetchEntries]")
		}

		rows, err := action.imsDBQ.FieldReports(req.Context(), action.imsDBQ, event.ID)
		if err != nil {
			return resp, herr.InternalServerError("Failed to fetch Field Reports", err).From("[FieldReports]")
		}
		storedFRs = make([]imsdb.FieldReport, len(rows))
		for i, row := range rows {
			storedFRs[i] = row.FieldReport
		}
	}

	resp = make(imsjson.FieldReportListItems, 0, len(storedFRs))
	for _, fr := range storedFRs {
		var entries []imsdb.ReportEntry
		var readable bool
		var item imsjson.FieldReportListItem
		if slim {
			readable = !limitedAccess || info.authored[fr.Number]
			entryInfo := info.entryInfo[fr.Number]
			item = fieldReportToListItem(fr, entryInfo.FirstAuthor,
				conv.FloatToTime(max(fr.Created, entryInfo.LastEntryCreated)),
				cmp.Or(fr.Summary.String, entrySummary(info.summaryText[fr.Number])), event)
		} else {
			entries = entriesByFR[fr.Number]
			readable = !limitedAccess || containsAuthor(entries, handle)
			sortEntries(entries)
			var author string
			if len(entries) > 0 {
				author = entries[0].Author
			}
			item = fieldReportToListItem(fr, author, lastModified(fr.Created, entries),
				listSummary(fr.Summary.String, entries), event)
		}
		if !readable {
			if filter.hasNumber {
				return resp, herr.Forbidden("The requestor does not have permission to access this particular Field Report", nil)
			}
			continue
		}
		if filter.match != nil && !filter.match(fieldReportSearchText(fr, item, entries)) {
			continue
		}
		resp = append(resp, item)
	}

	return resp, nil
}

func (action GetFieldReports) fetchAllEntries(ctx context.Context, eventID int32, entriesByFR map[int32][]imsdb.ReportEntry) *herr.HTTPError {
	reportEntries, err := action.imsDBQ.FieldReports_ReportEntries(
		ctx,
		action.imsDBQ,
		imsdb.FieldReports_ReportEntriesParams{
			Event:     eventID,
			Generated: true,
		},
	)
	if err != nil {
		return herr.InternalServerError("Failed to get FR report entries", err).From("[FieldReports_ReportEntries]")
	}
	for _, row := range reportEntries {
		entriesByFR[row.FieldReportNumber] = append(entriesByFR[row.FieldReportNumber], row.ReportEntry)
	}
	return nil
}

// fieldReportListInfo is what the Field Reports list needs of the event's
// report entries when there's no search.
type fieldReportListInfo struct {
	entryInfo   map[int32]imsdb.FieldReports_EntryInfoRow
	summaryText map[int32]string
	// authored is the Field Reports with an entry by the requestor. It's
	// only fetched for a requestor with limited access.
	authored map[int32]bool
}

func (action GetFieldReports) fetchListInfo(
	ctx context.Context, eventID int32, limitedAccess bool, handle string,
) (fieldReportListInfo, *herr.HTTPError) {
	info := fieldReportListInfo{
		entryInfo:   make(map[int32]imsdb.FieldReports_EntryInfoRow),
		summaryText: make(map[int32]string),
		authored:    make(map[int32]bool),
	}
	entryInfo, err := action.imsDBQ.FieldReports_EntryInfo(ctx, action.imsDBQ, eventID)
	if err != nil {
		return info, herr.InternalServerError("Failed to get FR report entries", err).From("[FieldReports_EntryInfo]")
	}
	for _, row := range entryInfo {
		info.entryInfo[row.FieldReportNumber] = row
	}
	summaries, err := action.imsDBQ.FieldReports_SummaryEntries(ctx, action.imsDBQ, eventID)
	if err != nil {
		return info, herr.InternalServerError("Failed to get FR report entries", err).From("[FieldReports_SummaryEntries]")
	}
	for _, row := range summaries {
		info.summaryText[row.Number] = row.Text
	}
	if limitedAccess {
		authored, err := action.imsDBQ.FieldReports_AuthoredBy(ctx, action.imsDBQ, imsdb.FieldReports_AuthoredByParams{
			Event:  eventID,
			Author: handle,
		})
		if err != nil {
			return info, herr.InternalServerError("Failed to get FR report entries", err).From("[FieldReports_AuthoredBy]")
		}
		for _, number := range authored {
			info.authored[number] = true
		}
	}
	return info, nil
}

// fieldReportToListItem slims a Field Report down for the Field Reports list.
// author is that of its first entry.
func fieldReportToListItem(
	fr imsdb.FieldReport, author string, lastModified time.Time, summary string, event imsdb.Event,
) imsjson.FieldReportListItem {
	return imsjson.FieldReportListItem{
		Event:        event.Name,
		Number:       fr.Number,
		Created:      conv.FloatToTime(fr.Created),
		LastModified: lastModified,
		Summary:      summary,
		Incident:     conv.SqlToInt32(fr.IncidentNumber),
		Junk:         fr.Junk,
		Author:       author,
	}
}

// fieldReportSearchText is everything a Field Report search looks through,
// i.e. what the Field Reports table used to search on the client.
func fieldReportSearchText(fr imsdb.FieldReport, item imsjson.FieldReportListItem, entries []imsdb.ReportEntry) string {
	var doc searchDoc
	doc.add(strconv.Itoa(int(fr.Number)), item.Author, fr.Summary.String)
	if item.Incident != nil {
		doc.add(strconv.Itoa(int(*item.Incident)))
	}
	doc.addEntries(entries)
	return doc.String()
}

func containsAuthor(entries []imsdb.ReportEntry, author string) bool {
	for _, e := range entries {
		if e.Author == author {
			return true
		}
	}
	return false
}

type GetFieldReport struct {
	imsDBQ             *store.DBQ
	userStore          *directory.UserStore
	imsAdmins          []string
	attachmentsEnabled bool
}

func (action GetFieldReport) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	resp, errHTTP := action.getFieldReport(req)
	if errHTTP != nil {
		errHTTP.From("[getFieldReport]").WriteResponse(w)
		return
	}
	mustWriteJSON(w, req, resp)
}

func (action GetFieldReport) getFieldReport(req *http.Request) (imsjson.FieldReport, *herr.HTTPError) {
	var response imsjson.FieldReport

	event, jwtCtx, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return response, errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&(authz.EventReadAllFieldReports|authz.EventReadOwnFieldReports) == 0 {
		return response, herr.Forbidden("The requestor does not have permission to read Field Reports on this Event", nil)
	}
	// i.e. they have EventReadOwnFieldReports, but not EventReadAllFieldReports
	limitedAccess := eventPermissions&authz.EventReadAllFieldReports == 0

	ctx := req.Context()

	fieldReportNumber, err := conv.ParseInt32(req.PathValue("fieldReportNumber"))
	if err != nil {
		return response, herr.BadRequest("Invalid field report number", err).From("[ParseInt32]")
	}

	fr, reportEntries, errHTTP := fetchFieldReport(ctx, action.imsDBQ, event.ID, fieldReportNumber)
	if errHTTP != nil {
		return response, errHTTP.From("[fetchFieldReport]")
	}

	if limitedAccess {
		if !containsAuthor(reportEntries, jwtCtx.Claims.RangerHandle()) {
			return response, herr.Forbidden("The requestor does not have permission to access this particular Field Report", nil)
		}
	}

	return fieldReportToJSON(fr, reportEntries, event, action.attachmentsEnabled), nil
}

func fieldReportToJSON(
	fr imsdb.FieldReport, reportEntries []imsdb.ReportEntry, event imsdb.Event, attachmentsEnabled bool,
) imsjson.FieldReport {
	entries := make([]imsjson.ReportEntry, 0)
	for _, re := range reportEntries {
		entries = append(entries, reportEntryToJSON(re, attachmentsEnabled))
	}
	return imsjson.FieldReport{
		Event:         event.Name,
		Number:        fr.Number,
		Created:       conv.FloatToTime(fr.Created),
		Version:       fr.Version,
		Summary:       conv.SqlToString(fr.Summary),
		Incident:      conv.SqlToInt32(fr.IncidentNumber),
		Junk:          &fr.Junk,
		ReportEntries: entries,
	}
}

func fetchFieldReport(ctx context.Context, imsDBQ *store.DBQ, eventID, fieldReportNumber int32) (
	imsdb.FieldReport, []imsdb.ReportEntry, *herr.HTTPError,
) {
	frRow, err := imsDBQ.FieldReport(ctx, imsDBQ,
		imsdb.FieldReportParams{
			Event:  eventID,
			Number: fieldReportNumber,
		},
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return imsdb.FieldReport{}, nil, herr.NotFound("Field Report does not exist", err).From("[FieldReport]")
		}
		return imsdb.FieldReport{}, nil, herr.InternalServerError("Failed to fetch Field Report", err).From("[FieldReport]")
	}
	reportEntryRows, err := imsDBQ.FieldReport_ReportEntries(ctx, imsDBQ,
		imsdb.FieldReport_ReportEntriesParams{
			Event:             eventID,
			FieldReportNumber: fieldReportNumber,
		})
	if err != nil {
		return imsdb.FieldReport{}, nil, herr.InternalServerError("Failed to fetch Report Entries", err).From("[FieldReport_ReportEntries]")
	}
	var reportEntries []imsdb.ReportEntry
	for _, rer := range reportEntryRows {
		reportEntries = append(reportEntries, rer.ReportEntry)
	}
	return frRow.FieldReport, reportEntries, nil
}

type EditFieldReport struct {
	imsDBQ      *store.DBQ
	userStore   *directory.UserStore
	eventSource *EventSourcerer
	imsAdmins   []string
}

func (action EditFieldReport) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	errHTTP := action.editFieldReport(req)
	if errHTTP != nil {
		errHTTP.From("[editFieldReport]").WriteResponse(w)
		return
	}
	herr.WriteNoContentResponse(w, "Success")
}
func (action EditFieldReport) editFieldReport(req *http.Request) *herr.HTTPError {
	event, jwt, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&(authz.EventWriteAllFieldReports|authz.EventWriteOwnFieldReports) == 0 {
		return herr.Forbidden("The requestor does not have permission to edit Field Reports on this Event", nil)
	}
	// i.e. they have EventWriteOwnFieldReports, but not EventWriteAllFieldReports
	limitedAccess := eventPermissions&authz.EventWriteAllFieldReports == 0

	ctx := req.Context()
	err := req.ParseForm()
	if err != nil {
		return herr.BadRequest("Failed to parse form data", err).From("[ParseForm]")
	}
	fieldReportNumber, err := conv.ParseInt32(req.PathValue("fieldReportNumber"))
	if err != nil {
		return herr.BadRequest("Invalid field report number", err).From("[ParseInt32]")
	}
	author := jwt.Claims.RangerHandle()
	if limitedAccess {
		isPrevAuthor, errHTTP := action.isPreviousAuthor(req, event.ID, fieldReportNumber, author)
		if errHTTP != nil {
			return errHTTP.From("[isPreviousAuthor]")
		}
		if !isPrevAuthor {
			return herr.Forbidden("The requestor does not have permission to edit this Field Report", nil)
		}
	}

	frr, err := action.imsDBQ.FieldReport(ctx, action.imsDBQ,
		imsdb.FieldReportParams{
			Event:  event.ID,
			Number: fieldReportNumber,
		},
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return herr.NotFound("Field Report does not exist", err).From("[FieldReport]")
		}
		return herr.InternalServerError("Failed to fetch Field Report", err).From("[FieldReport]")
	}
	storedFR := frr.FieldReport

	// If there's an "action" in the form, we're either linking or unlinking this FR from an Incident.
	if queryAction := req.FormValue("action"); queryAction != "" {
		// Attaching or detaching a Field Report changes the Incident too.
		if eventPermissions&authz.EventWriteIncidents == 0 {
			return herr.Forbidden("The requestor does not have EventWriteIncidents permission, which is needed to change a Field Report's Incident", nil)
		}
		targetIncidentVal := req.FormValue("incident")

		// TODO: get rid of this "action" framework, and just allow a standard POST, as with visit's incident field.
		errHTTP = action.handleLinkToIncident(ctx, storedFR, event, queryAction, targetIncidentVal, author)
		if errHTTP != nil {
			return errHTTP.From("[handleLinkToIncident]")
		}
	}

	requestFR, errHTTP := readBodyAs[imsjson.FieldReport](req)
	if errHTTP != nil {
		return errHTTP.From("[readBodyAs]")
	}
	// This is fine, as it may be that only a link/unlink was requested
	if requestFR.Number == 0 {
		slog.Debug("No field report number provided")
		return nil
	}

	errHTTP = action.updateFieldReport(ctx, event, fieldReportNumber, requestFR, author)
	if errHTTP != nil {
		return errHTTP.From("[updateFieldReport]")
	}
	return nil
}

func (action EditFieldReport) updateFieldReport(
	ctx context.Context, event imsdb.Event, fieldReportNumber int32,
	requestFR imsjson.FieldReport, author string,
) *herr.HTTPError {
	errHTTP := tooLong(requestFR.Summary, "summary", maxIncidentTextChars)
	if errHTTP != nil {
		return errHTTP
	}
	for range maxCASAttempts {
		conflict, errHTTP := retryOnDeadlock(func() (bool, *herr.HTTPError) {
			return action.updateFieldReportAttempt(ctx, event, fieldReportNumber, requestFR, author)
		})
		if errHTTP != nil {
			return errHTTP.From("[updateFieldReportAttempt]")
		}
		if !conflict {
			return nil
		}
	}
	return herr.Conflict("The field report is being modified concurrently. Please try again.", nil)
}

func (action EditFieldReport) updateFieldReportAttempt(
	ctx context.Context, event imsdb.Event, fieldReportNumber int32,
	requestFR imsjson.FieldReport, author string,
) (conflict bool, errHTTP *herr.HTTPError) {
	frr, err := action.imsDBQ.FieldReport(ctx, action.imsDBQ,
		imsdb.FieldReportParams{
			Event:  event.ID,
			Number: fieldReportNumber,
		},
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return false, herr.NotFound("Field Report does not exist", err).From("[FieldReport]")
		}
		return false, herr.InternalServerError("Failed to fetch Field Report", err).From("[FieldReport]")
	}
	storedFR := frr.FieldReport
	expectedVersion := storedFR.Version

	txn, err := action.imsDBQ.Begin()
	if err != nil {
		return false, herr.InternalServerError("Failed to begin transaction", err).From("[Begin]")
	}
	defer rollback(txn)

	var logs []string
	if requestFR.Summary != nil {
		storedFR.Summary = conv.StringToSql(requestFR.Summary, 0)
		logs = append(logs, "Changed summary to: "+*requestFR.Summary)
	}
	applyJunkChange(&storedFR.Junk, requestFR.Junk, &logs)
	// A request that only appends report entries is applied without the
	// guarded update below; see updateIncidentAttempt.
	if len(logs) > 0 {
		// The version-guarded update is the concurrency gate; see updateIncidentAttempt.
		rows, err := action.imsDBQ.UpdateFieldReport(ctx, txn,
			imsdb.UpdateFieldReportParams{
				Event:          storedFR.Event,
				Number:         storedFR.Number,
				Version:        expectedVersion,
				Summary:        storedFR.Summary,
				IncidentNumber: storedFR.IncidentNumber,
				Junk:           storedFR.Junk,
			},
		)
		if err != nil {
			return false, herr.InternalServerError("Failed to update Field Report", err).From("[UpdateFieldReport]")
		}
		if rows == 0 {
			// Stale version or vanished row; re-read to tell which.
			_, err = action.imsDBQ.FieldReportVersion(ctx, action.imsDBQ, imsdb.FieldReportVersionParams{
				Event:  event.ID,
				Number: fieldReportNumber,
			})
			if err != nil {
				if errors.Is(err, sql.ErrNoRows) {
					return false, herr.NotFound("Field Report does not exist", err).From("[FieldReportVersion]")
				}
				return false, herr.InternalServerError("Failed to fetch Field Report", err).From("[FieldReportVersion]")
			}
			return true, nil
		}
	}
	errHTTP = addChangeReportEntries(ctx, action.imsDBQ, txn, event.ID, storedFR.Number, author,
		logs, requestFR.ReportEntries, addFRReportEntry)
	if errHTTP != nil {
		return false, errHTTP.From("[addChangeReportEntries]")
	}

	err = txn.Commit()
	if err != nil {
		return false, herr.InternalServerError("Failed to commit transaction", err).From("[Commit]")
	}

	action.eventSource.notifyFieldReportUpdate(event.ID, storedFR.Number)
	return false, nil
}

func (action EditFieldReport) handleLinkToIncident(
	ctx context.Context,
	storedFR imsdb.FieldReport,
	event imsdb.Event,
	queryAction string,
	targetIncidentVal string,
	actor string,
) *herr.HTTPError {
	previousIncident := storedFR.IncidentNumber
	fieldReportNumber := storedFR.Number

	var newIncident sql.NullInt32
	var entryText string
	switch queryAction {
	case "attach":
		num, err := conv.ParseInt32(targetIncidentVal)
		if err != nil {
			return herr.BadRequest("Invalid incident number for attachment of FR", err).From("[ParseInt32]")
		}
		newIncident = sql.NullInt32{Int32: num, Valid: true}
		entryText = fmt.Sprintf("Attached to incident: %v", num)
	case "detach":
		newIncident = sql.NullInt32{}
		entryText = fmt.Sprintf("Detached from incident: %v", previousIncident.Int32)
	default:
		return herr.BadRequest("Invalid action", fmt.Errorf("provided bad action was %v", queryAction))
	}
	err := action.imsDBQ.AttachFieldReportToIncident(ctx, action.imsDBQ,
		imsdb.AttachFieldReportToIncidentParams{
			IncidentNumber: newIncident,
			Event:          event.ID,
			Number:         fieldReportNumber,
		},
	)
	if err != nil {
		const mySQLErNoReferencedRow2 = 1452
		mysqlErr, ok := errors.AsType[*mysql.MySQLError](err)
		if ok && mysqlErr.Number == mySQLErNoReferencedRow2 {
			return herr.NotFound("No such Incident", err).From("[AttachFieldReportToIncident]")
		}
		return herr.InternalServerError("Failed to attach Field Report to incident", err).From("[AttachFieldReportToIncident]")
	}
	_, errHTTP := addFRReportEntry(ctx, action.imsDBQ, action.imsDBQ, event.ID, fieldReportNumber, newReportEntry{
		author:    actor,
		text:      entryText,
		generated: true,
	})
	if errHTTP != nil {
		return errHTTP.From("[addFRReportEntry]")
	}
	defer action.eventSource.notifyFieldReportUpdate(event.ID, fieldReportNumber)
	defer action.eventSource.notifyIncidentUpdates(event.ID, previousIncident.Int32, newIncident.Int32)
	// #nosec G706 // log injection
	slog.Info("Attached Field Report to newIncident",
		"event", event.ID,
		"newIncident", newIncident.Int32,
		"previousIncident", previousIncident.Int32,
		"field report", fieldReportNumber,
	)
	return nil
}

func (action EditFieldReport) isPreviousAuthor(
	req *http.Request,
	eventID int32,
	fieldReportNumber int32,
	author string,
) (isPreviousAuthor bool, errHTTP *herr.HTTPError) {
	entries, err := action.imsDBQ.FieldReport_ReportEntries(req.Context(), action.imsDBQ,
		imsdb.FieldReport_ReportEntriesParams{
			Event:             eventID,
			FieldReportNumber: fieldReportNumber,
		},
	)
	if err != nil {
		return false, herr.InternalServerError("Failed to fetch Field Report ReportEntries", err).From("[FieldReport_ReportEntries]")
	}
	authorMatch := false
	for _, entry := range entries {
		if entry.ReportEntry.Author == author {
			authorMatch = true
			break
		}
	}
	return authorMatch, nil
}

type NewFieldReport struct {
	imsDBQ      *store.DBQ
	userStore   *directory.UserStore
	eventSource *EventSourcerer
	imsAdmins   []string
}

func (action NewFieldReport) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	number, location, errHTTP := action.newFieldReport(req)
	if errHTTP != nil {
		errHTTP.From("[newFieldReport]").WriteResponse(w)
		return
	}

	w.Header().Set("IMS-Field-Report-Number", strconv.Itoa(int(number)))
	w.Header().Set("Location", location)
	herr.WriteCreatedResponse(w, http.StatusText(http.StatusCreated))
}

func (action NewFieldReport) newFieldReport(req *http.Request) (frNumber int32, location string, errHTTP *herr.HTTPError) {
	event, jwtCtx, eventPermissions, errHTTP := getEventPermissions(req, action.imsDBQ, action.userStore, action.imsAdmins)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[getEventPermissions]")
	}
	if eventPermissions&(authz.EventWriteAllFieldReports|authz.EventWriteOwnFieldReports) == 0 {
		return 0, "", herr.Forbidden("The requestor does not have permission to write Field Reports on this Event", nil)
	}
	ctx := req.Context()

	fr, errHTTP := readBodyAs[imsjson.FieldReport](req)
	if errHTTP != nil {
		return 0, "", errHTTP.From("[readBodyAs]")
	}

	if fr.Incident != nil {
		return 0, "", herr.BadRequest("A new Field Report may not be attached to an incident", nil)
	}
	errHTTP = tooLong(fr.Summary, "summary", maxIncidentTextChars)
	if errHTTP != nil {
		return 0, "", errHTTP
	}

	author := jwtCtx.Claims.RangerHandle()

	// The number allocation can race a concurrent creator; see newIncident.
	created := conv.TimeToFloat(time.Now())
	var newFrNum int32
	for attempt := 1; ; attempt++ {
		var err error
		newFrNum, err = action.imsDBQ.NextFieldReportNumber(ctx, action.imsDBQ, event.ID)
		if err != nil {
			return 0, "", herr.InternalServerError("Failed to find next Field Report number", err).From("[NextFieldReportNumber]")
		}
		err = action.imsDBQ.CreateFieldReport(ctx, action.imsDBQ,
			imsdb.CreateFieldReportParams{
				Event:          event.ID,
				Number:         newFrNum,
				Created:        created,
				Summary:        conv.StringToSql(fr.Summary, 0),
				IncidentNumber: sql.NullInt32{},
			},
		)
		if err == nil {
			break
		}
		if !isDuplicateKeyError(err) {
			return 0, "", herr.InternalServerError("Failed to create Field Report", err).From("[CreateFieldReport]")
		}
		if attempt == maxNumberAllocAttempts {
			return 0, "", herr.Conflict("Field Reports are being created concurrently. Please try again.", err).From("[CreateFieldReport]")
		}
	}
	fr.Number = newFrNum

	_, errHTTP = retryOnDeadlock(func() (struct{}, *herr.HTTPError) {
		var none struct{}
		txn, err := action.imsDBQ.Begin()
		if err != nil {
			return none, herr.InternalServerError("Failed to begin transaction", err).From("[Begin]")
		}
		defer rollback(txn)

		var logs []string
		if fr.Summary != nil {
			logs = append(logs, "Changed summary to: "+*fr.Summary)
		}
		// A Field Report's authors are the authors of its entries, and that's
		// who "own Field Reports" access admits. One created with nothing in it
		// (e.g. to attach a file to) would have no author, locking its creator out.
		if len(logs) == 0 && !slices.ContainsFunc(fr.ReportEntries, func(e imsjson.ReportEntry) bool { return e.Text != "" }) {
			logs = append(logs, "Created Field Report")
		}
		errHTTP := addChangeReportEntries(ctx, action.imsDBQ, txn, event.ID, fr.Number, author,
			logs, fr.ReportEntries, addFRReportEntry)
		if errHTTP != nil {
			return none, errHTTP.From("[addChangeReportEntries]")
		}

		err = txn.Commit()
		if err != nil {
			return none, herr.InternalServerError("Failed to commit transaction", err).From("[Commit]")
		}
		return none, nil
	})
	if errHTTP != nil {
		return 0, "", errHTTP
	}

	loc := fmt.Sprintf("/ims/api/events/%v/field_reports/%v", event.Name, fr.Number)
	defer action.eventSource.notifyFieldReportUpdate(event.ID, fr.Number)
	return fr.Number, loc, nil
}
