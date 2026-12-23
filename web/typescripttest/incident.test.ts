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

// Tests for incident.ts against the real templ-rendered incident page
// (incident.templ).

import { beforeEach, expect, test, vi } from "vitest";
import type * as ims from "../typescript/ims.ts";
import { answerDialog, change, jsonResponse, loadFixture, MockFlatpickr, mockFetch, mockXHR, problemResponse } from "./helpers.ts";

let page: typeof import("../typescript/incident.ts");

const eventName = "2025";
const eventId = 1;

let serverEventAccess: ims.AuthInfoEventAccess;
let serverIncident: ims.Incident;
let serverPersonnel: ims.Personnel[];
let serverTypes: ims.IncidentType[];
let serverEvents: ims.EventData[];
let serverPlaces: ims.Places;
let serverFieldReports: ims.FieldReport[];
let serverVisits: ims.Visit[];
let serverDayNames: ims.EventDayName[];
let serverOnDutyAvailable: boolean;
let serverOnDuty: ims.OnDutyRanger[];

beforeEach((): void => {
    vi.resetModules();
    loadFixture("incident.html");
    window.history.replaceState(null, "", `/ims/app/events/${eventName}/incidents/1`);
    serverDayNames = [];
    serverOnDutyAvailable = true;
    serverOnDuty = [
        { handle: "Hot Slots", position: "Dirt" },
        { handle: "Tool", position: "Green Dot" },
        { handle: "Tulsa", position: "Dirt" },
        { handle: "Zebra", position: "Echelon Field" },
    ];

    // requestEventSourceLock requires a secure context, which happy-dom
    // doesn't claim to be, and the Web Locks API, which happy-dom leaves
    // null. Park the lock request forever so the page doesn't loop
    // reacquiring the EventSource.
    vi.stubGlobal("isSecureContext", true);
    Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request: (): Promise<undefined> => new Promise<undefined>((): void => {}) },
    });

    serverEventAccess = {
        event_id: eventId,
        readIncidents: true,
        writeIncidents: true,
        writeFieldReports: true,
        readVisits: true,
        writeVisits: true,
        attachFiles: true,
    };
    serverIncident = {
        number: 1,
        event: eventName,
        state: "on_scene",
        priority: 3,
        summary: "Dust storm",
        created: "2025-08-25T09:00:00Z",
        started: "2025-08-25T10:00:00Z",
        rangers: [{ handle: "Tool", role: "lead" }, { handle: "Hot Slots" }],
        incident_type_ids: [1],
        location: { name: "The Man", address: "12:00 & A", description: "by the fire" },
        report_entries: [
            { id: 1, created: "2025-08-25T10:00:00Z", author: "Hot Slots", text: "Changed state: on_scene", system_entry: true },
            { id: 2, created: "2025-08-25T10:05:00Z", author: "Hot Slots", text: "Dust storm at the Man", system_entry: false },
        ],
        linked_incidents: [{ event_id: eventId, event_name: eventName, number: 5, summary: "Related" }],
    };
    serverPersonnel = [
        { handle: "Hot Slots", status: "active", directory_id: 1234 },
        { handle: "Tool", status: "active", directory_id: null },
        { handle: "Tulsa", status: "active", directory_id: 5678 },
        { handle: "Bean Counter", status: "auditor", directory_id: 9 },
    ];
    serverTypes = [
        { id: 1, name: "Junk", hidden: false, description: "Erroneously-created incidents" },
        { id: 2, name: "Lost Child", hidden: false, description: "A lost child" },
        { id: 3, name: "Old Type", hidden: true, description: "" },
    ];
    serverEvents = [
        { id: eventId, name: eventName, map_url: "https://map.example.com/2025" },
        { id: 2, name: "2015" },
    ];
    serverPlaces = {
        camp: [{ name: "Camp Friendly", location_string: "5:00 & C" }],
        art: [{ name: "Trash Fence Gallery", location_string: "11:30 & K" }],
        mv: [{ name: "Disco Bus" }],
        other: [{ name: "First Camp", location_string: null }],
    };
    serverFieldReports = [
        {
            number: 7,
            incident: 1,
            summary: "FR about storm",
            report_entries: [
                { id: 21, created: "2025-08-25T10:10:00Z", author: "Tool", text: "from the field", system_entry: false },
            ],
        },
        { number: 8, incident: null, summary: "Unattached FR", report_entries: [] },
        { number: 9, incident: 3, summary: "Other incident's FR", report_entries: [] },
    ];
    serverVisits = [
        {
            number: 2,
            incident: 1,
            guest_preferred_name: "Sparkle",
            report_entries: [
                { id: 31, created: "2025-08-25T10:15:00Z", author: "Moon Dog", text: "visit note", system_entry: false },
            ],
        },
        { number: 3, incident: null, guest_preferred_name: "Wanderer", report_entries: [] },
    ];
});

// The list endpoints answer with slimmed-down copies of the server's records,
// which the page fetches in full only when they're attached to the incident.
function fieldReportListItem(fr: ims.FieldReport): ims.FieldReportListItem {
    return {
        number: fr.number ?? null,
        incident: fr.incident ?? null,
        summary: fr.summary ?? null,
        author: fr.report_entries?.[0]?.author ?? null,
        junk: fr.junk ?? false,
    };
}

function visitListItem(visit: ims.Visit): ims.VisitListItem {
    return {
        number: visit.number ?? null,
        incident: visit.incident ?? null,
        guest_preferred_name: visit.guest_preferred_name ?? null,
        guest_legal_name: visit.guest_legal_name ?? null,
        junk: visit.junk ?? false,
    };
}

function incidentRoutes(url: string, init?: RequestInit): Response | undefined {
    const hasBody = init?.body != null;
    if (url === `/ims/api/auth?event_id=${eventName}`) {
        return jsonResponse({
            authenticated: true,
            user: "Tester",
            admin: false,
            event_access: { [eventName]: serverEventAccess },
            on_duty_available: serverOnDutyAvailable,
        });
    }
    if (url.startsWith(`/ims/api/events/${eventName}/on_duty?at=`)) {
        return jsonResponse(serverOnDuty);
    }
    if (url === "/ims/api/events") {
        return jsonResponse(serverEvents);
    }
    if (url === `/ims/api/personnel?event_id=${eventName}`) {
        return jsonResponse(serverPersonnel);
    }
    if (url === `/ims/api/events/${eventName}/day_names`) {
        return jsonResponse(serverDayNames);
    }
    if (url === "/ims/api/incident_types") {
        return jsonResponse(serverTypes);
    }
    if (url === `/ims/api/events/${eventName}/places?exclude_external_data=true`) {
        return jsonResponse(serverPlaces);
    }
    if (url === `/ims/api/events/${eventName}/field_reports` && !hasBody) {
        return jsonResponse(serverFieldReports.map(fieldReportListItem));
    }
    if (url === `/ims/api/events/${eventName}/visits` && !hasBody) {
        return jsonResponse(serverVisits.map(visitListItem));
    }
    const listNumberMatch = url.match(new RegExp(`^/ims/api/events/${eventName}/(field_reports|visits)\\?number=(\\d+)$`));
    if (listNumberMatch && !hasBody) {
        const number = Number(listNumberMatch[2]);
        const item = listNumberMatch[1] === "field_reports"
            ? serverFieldReports.filter((fr: ims.FieldReport): boolean => fr.number === number).map(fieldReportListItem)
            : serverVisits.filter((v: ims.Visit): boolean => v.number === number).map(visitListItem);
        return item.length > 0 ? jsonResponse(item) : problemResponse("Not found", 404);
    }
    const fullFieldReportMatch = url.match(new RegExp(`^/ims/api/events/${eventName}/field_reports/(\\d+)$`));
    if (fullFieldReportMatch && !hasBody) {
        const fr = serverFieldReports.find((fr: ims.FieldReport): boolean => fr.number === Number(fullFieldReportMatch[1]));
        return fr != null ? jsonResponse(fr) : problemResponse("Not found", 404);
    }
    const fullVisitMatch = url.match(new RegExp(`^/ims/api/events/${eventName}/visits/(\\d+)$`));
    if (fullVisitMatch && !hasBody) {
        const visit = serverVisits.find((v: ims.Visit): boolean => v.number === Number(fullVisitMatch[1]));
        return visit != null ? jsonResponse(visit) : problemResponse("Not found", 404);
    }
    if (url.startsWith(`/ims/api/events/${eventName}/incidents/1/rangers/`)) {
        return new Response(null, { status: 204 });
    }
    // The type and link sub-resources apply their one change to serverIncident,
    // rather than replacing a list, so a test can see whether two mutations in
    // flight at once both survive.
    const typeMatch = url.match(new RegExp(`^/ims/api/events/${eventName}/incidents/\\d+/incident_types/(\\d+)$`));
    if (typeMatch) {
        const typeId = Number(typeMatch[1]);
        const current = serverIncident.incident_type_ids ?? [];
        serverIncident.incident_type_ids = init?.method === "DELETE"
            ? current.filter((t: number): boolean => t !== typeId)
            : current.concat(current.includes(typeId) ? [] : [typeId]);
        return new Response(null, { status: 204 });
    }
    const linkMatch = url.match(
        new RegExp(`^/ims/api/events/${eventName}/incidents/\\d+/linked_incidents/([^/]+)/(\\d+)$`));
    if (linkMatch) {
        const linkedEventName = decodeURIComponent(linkMatch[1]!);
        const linkedNumber = Number(linkMatch[2]);
        const current = serverIncident.linked_incidents ?? [];
        serverIncident.linked_incidents = init?.method === "DELETE"
            ? current.filter((l: ims.LinkedIncident): boolean =>
                !(l.event_name === linkedEventName && l.number === linkedNumber))
            : current.concat([{
                event_id: serverEvents.find((e: ims.EventData): boolean => e.name === linkedEventName)?.id ?? null,
                event_name: linkedEventName,
                number: linkedNumber,
            }]);
        return new Response(null, { status: 204 });
    }
    if (url.startsWith(`/ims/api/events/${eventName}/incidents/1/report_entries/`) && hasBody) {
        return new Response(null, { status: 204 });
    }
    if (url === `/ims/api/events/${eventName}/incidents/1/attachments` && hasBody) {
        return new Response(null, { status: 200 });
    }
    if (url === `/ims/api/events/${eventName}/incidents` && hasBody) {
        // Incident creation.
        serverIncident.number = 42;
        return new Response(null, { status: 201, headers: { "IMS-Incident-Number": "42" } });
    }
    if ((url === `/ims/api/events/${eventName}/incidents/1` || url === `/ims/api/events/${eventName}/incidents/42`) && !hasBody) {
        return jsonResponse(serverIncident, 200);
    }
    if ((url === `/ims/api/events/${eventName}/incidents/1` || url === `/ims/api/events/${eventName}/incidents/42`) && hasBody) {
        return new Response(null, { status: 204 });
    }
    if (url.startsWith(`/ims/api/events/${eventName}/field_reports/`) && hasBody) {
        return new Response(null, { status: 204 });
    }
    if (url.startsWith(`/ims/api/events/${eventName}/visits/`) && hasBody) {
        return new Response(null, { status: 204 });
    }
    return undefined;
}

// Import incident.ts with a fake server behind it, and wait for the page to
// finish initializing (the loading overlay goes away at the end of init).
async function initIncidentPage(handler: (url: string, init?: RequestInit) => Response | undefined = incidentRoutes) {
    const mock = mockFetch(handler);
    page = await import("../typescript/incident.ts");
    await vi.waitFor((): void => {
        expect(document.getElementById("loading-overlay")!.style.display).toBe("none");
    });
    return mock;
}

function inputValue(id: string): string {
    return (document.getElementById(id) as HTMLInputElement).value;
}

// The JSON bodies POSTed to the given URL, oldest first.
function postedBodies(mock: ReturnType<typeof mockFetch>, url: string): unknown[] {
    return mock.mock.calls
        .filter(([u, init]): boolean => u === url && init?.body != null)
        .map(([, init]): unknown => JSON.parse(init!.body as string));
}

interface RecordedRequest {
    method: string;
    url: string;
}

// Every request to a URL matching the pattern, oldest first. Unlike
// postedBodies, this covers the bodiless DELETEs too.
function requestsMatching(mock: ReturnType<typeof mockFetch>, pattern: RegExp): RecordedRequest[] {
    return mock.mock.calls
        .filter(([url]): boolean => pattern.test(url))
        .map(([url, init]): RecordedRequest => ({
            method: init?.method ?? "GET",
            url: url,
        }));
}

test("page init draws the incident fields from the API", async (): Promise<void> => {
    await initIncidentPage();

    expect(inputValue("incident_number")).toBe("1");
    expect((document.getElementById("incident_state") as HTMLSelectElement).value).toBe("on_scene");
    expect(inputValue("incident_summary")).toBe("Dust storm");
    expect(inputValue("incident_location_name")).toBe("The Man");
    expect(inputValue("incident_location_address")).toBe("12:00 & A");
    expect(inputValue("incident_location_description")).toBe("by the fire");
    expect(document.title).toBe("#1 Dust storm | 2025");
    expect(document.getElementById("error_info")!.classList.contains("hidden")).toBe(true);

    // The started datetime went into the flatpickr, which shows 03:00, the time
    // in Los Angeles, and the timezone label names that zone.
    const fp = MockFlatpickr.instances.find((f: MockFlatpickr): boolean => f.input.id === "started_datetime")!;
    expect(fp.selectedDates[0]!.getTime()).toBe(new Date(2025, 7, 25, 3, 0).getTime());
    expect(fp.altInput.id).toBe("alt_started_datetime");

    // attachFiles access unhides the attach button; the map link points at the
    // event's map URL.
    expect(document.getElementById("attach_file")!.classList.contains("hidden")).toBe(false);
    const mapLink = document.getElementById("map-link") as HTMLAnchorElement;
    expect(mapLink.href).toBe("https://map.example.com/2025");
    expect(mapLink.classList.contains("d-none")).toBe(false);
});

test("the started time's tooltip includes the day's name", async (): Promise<void> => {
    serverDayNames = [{ date: "2025-08-25", name: "Burn Night" }];
    await initIncidentPage();

    expect(document.getElementById("alt_started_datetime")!.title).toBe("Burn Night Mon, 2025-08-25 at 03:00:00 PDT");
    expect(inputValue("alt_started_datetime")).toBe("Burn Night Mon, Aug 25, 2025 @ 03:00");
});

test("the started time's tooltip is the plain date on an unnamed day", async (): Promise<void> => {
    await initIncidentPage();

    expect(document.getElementById("alt_started_datetime")!.title).toBe("Mon, 2025-08-25 at 03:00:00 PDT");
    expect(inputValue("alt_started_datetime")).toBe("Mon, Aug 25, 2025 @ 03:00");
});

test("rangers and incident types are drawn with their add datalists", async (): Promise<void> => {
    await initIncidentPage();

    // Rangers are sorted by handle. Hot Slots has a directory_id, so it links
    // to the Clubhouse; Tool keeps its role in the role input.
    const rangerItems = [...document.querySelectorAll<HTMLLIElement>("#incident_rangers_list li")];
    expect(rangerItems.map((li: HTMLLIElement): string | undefined => li.dataset["rangerHandle"])).toEqual(["Hot Slots", "Tool"]);
    const hotSlotsLink = rangerItems[0]!.querySelector("a")!;
    expect(hotSlotsLink.textContent).toBe("Hot Slots");
    expect(hotSlotsLink.href).toBe("https://ranger-clubhouse.burningman.org/person/1234");
    expect(rangerItems[1]!.querySelector("input")!.value).toBe("lead");

    // The Ranger add datalist holds all personnel except auditors.
    const handleOptions = [...document.querySelectorAll<HTMLOptionElement>("#ranger_handles option")]
        .map((o: HTMLOptionElement): string => o.value);
    expect(handleOptions).toEqual(["", "Hot Slots", "Tool", "Tulsa"]);

    // The incident's one type is listed; the add datalist skips hidden types.
    const typeItems = [...document.querySelectorAll<HTMLLIElement>("#incident_types_list li")];
    expect(typeItems.length).toBe(1);
    expect(typeItems[0]!.querySelector("span")!.textContent).toBe("Junk");
    expect(typeItems[0]!.dataset["incidentTypeId"]).toBe("1");
    const typeOptions = [...document.querySelectorAll<HTMLOptionElement>("#incident_types option")]
        .map((o: HTMLOptionElement): string => o.value);
    expect(typeOptions).toEqual(["", "Junk", "Lost Child"]);

    // The type info modal lists visible types with descriptions.
    const infoNames = [...document.querySelectorAll("#incident-type-info .type-name")]
        .map((d: Element): string | null => d.textContent);
    expect(infoNames).toEqual(["Junk", "Lost Child"]);
});

// Each Ranger listed for an attached Visit, as "handle|role|tag|tag link".
function visitRangerRows(): string[] {
    return Array.from(document.querySelectorAll<HTMLLIElement>("#incident_rangers_list li[data-visit-ranger-handle]"))
        .map((li: HTMLLIElement): string => {
            const visitLink = li.querySelector<HTMLAnchorElement>(".visit-ranger-visit")!;
            return [
                li.querySelector(".visit-ranger-handle")!.textContent,
                li.querySelector(".visit-ranger-role")!.textContent,
                visitLink.textContent,
                visitLink.getAttribute("href"),
            ].join("|");
        });
}

test("the Rangers on attached Visits are listed after the incident's own, read-only", async (): Promise<void> => {
    serverVisits = [
        { number: 2, incident: 1, rangers: [{ handle: "Tulsa", role: "Sitter" }, { handle: "Tool" }], report_entries: [] },
        // Not attached to this incident
        { number: 3, incident: null, rangers: [{ handle: "Zebra" }], report_entries: [] },
        // Junk
        { number: 4, incident: 1, junk: true, rangers: [{ handle: "Bean Counter" }], report_entries: [] },
    ];
    await initIncidentPage();

    const rangerItems = [...document.querySelectorAll<HTMLLIElement>("#incident_rangers_list li[data-ranger-handle]")];
    expect(rangerItems.map((li: HTMLLIElement): string | undefined => li.dataset["rangerHandle"])).toEqual(["Hot Slots", "Tool"]);
    // Tool is on both the incident and the visit, so is listed twice.
    expect(visitRangerRows()).toEqual([
        "Tool||from VS #2|/ims/app/events/2025/visits/2",
        "Tulsa|Sitter|from VS #2|/ims/app/events/2025/visits/2",
    ]);
    const tulsa = document.querySelector<HTMLLIElement>('#incident_rangers_list li[data-visit-ranger-handle="Tulsa"]')!;
    expect(tulsa.querySelector<HTMLAnchorElement>(".visit-ranger-handle a")!.href)
        .toBe("https://ranger-clubhouse.burningman.org/person/5678");
    expect(tulsa.querySelector("input")).toBeNull();
    expect(tulsa.querySelector("button")).toBeNull();
});

test("a visit broadcast redraws the Rangers on that visit", async (): Promise<void> => {
    await initIncidentPage();
    expect(visitRangerRows()).toEqual([]);

    serverVisits[0] = { ...serverVisits[0]!, rangers: [{ handle: "Tulsa" }] };
    const channel = new BroadcastChannel("visit_update");
    channel.postMessage({ event_id: eventId, visit_number: 2 });

    await vi.waitFor((): void => {
        expect(visitRangerRows()).toEqual(["Tulsa||from VS #2|/ims/app/events/2025/visits/2"]);
    });
    channel.close();
});

test("the places datalist is drawn sorted, with type-specific labels", async (): Promise<void> => {
    await initIncidentPage();

    const options = [...document.querySelectorAll<HTMLOptionElement>("#places-list option")];
    expect(options.map((o: HTMLOptionElement): string => o.value)).toEqual([
        "",
        "Camp Friendly (5:00 & C)",
        "Disco Bus (MV)",
        "First Camp (??)",
        "Trash Fence Gallery (Art) (11:30 & K)",
    ]);
    expect(options[4]!.dataset["type"]).toBe("Art");
    expect(options[4]!.dataset["address"]).toBe("11:30 & K");
});

test("attached field reports and visits are listed, with the attach dropdown", async (): Promise<void> => {
    await initIncidentPage();

    const attached = [...document.querySelectorAll<HTMLLIElement>("#attached_field_reports li")];
    expect(attached.length).toBe(2);
    expect(attached[0]!.dataset["frNumber"]).toBe("7");
    expect(attached[0]!.querySelector("a")!.textContent).toBe("FR #7 (Tool): FR about storm");
    expect(attached[0]!.querySelector("a")!.getAttribute("href")).toBe("/ims/app/events/2025/field_reports/7");
    expect(attached[1]!.dataset["visitNumber"]).toBe("2");
    expect(attached[1]!.querySelector("a")!.textContent).toBe("VS #2: Sparkle");
    expect(attached[1]!.querySelector("a")!.getAttribute("href")).toBe("/ims/app/events/2025/visits/2");

    // The attach dropdown offers the unattached FR#8 and VS#3, plus FR#9 that
    // belongs to another incident, but not the ones already attached here.
    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    const values = [...select.options].map((o: HTMLOptionElement): string => o.value);
    expect(values).toEqual(["", "FR#8", "VS#3", "FR#9"]);
});

test("report entries from the incident, field reports, and visits are merged in order", async (): Promise<void> => {
    await initIncidentPage();

    const entries = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry")];
    const texts = entries.map((e: HTMLDivElement): string | null => e.querySelector(".report_entry_text")!.textContent);
    expect(texts).toEqual(["Changed state: on_scene", "Dust storm at the Man", "from the field", "visit note"]);

    expect(entries[0]!.classList.contains("report_entry_system")).toBe(true);
    expect(entries[1]!.classList.contains("report_entry_user")).toBe(true);
    expect(entries[2]!.classList.contains("report_entry_merged")).toBe(true);
    expect(entries[2]!.querySelector("a")!.textContent).toBe("field report #7");
    expect(entries[3]!.querySelector("a")!.textContent).toBe("VS #2");

    // History (system entries) is hidden until the checkbox is checked.
    expect(document.getElementById("report_entries")!.classList.contains("hide-history")).toBe(true);
});

test("report entries on a named day show the day's name before the timestamp", async (): Promise<void> => {
    // 2025-08-25T10:00:00Z is still 08-25 in IMS's time zone, but
    // 2025-08-26T05:00:00Z is 08-25 there too, which a UTC date would get wrong.
    serverIncident.report_entries = [
        { id: 1, created: "2025-08-25T10:05:00Z", author: "Hot Slots", text: "named day", system_entry: false },
        { id: 2, created: "2025-08-26T05:00:00Z", author: "Hot Slots", text: "late that night", system_entry: false },
        { id: 3, created: "2025-08-27T18:00:00Z", author: "Hot Slots", text: "unnamed day", system_entry: false },
    ];
    serverFieldReports = [];
    serverVisits = [];
    serverDayNames = [{ date: "2025-08-25", name: "Burn Night" }];
    await initIncidentPage();

    const metadataFor = (text: string): HTMLElement =>
        [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry")]
            .find((e: HTMLDivElement): boolean => e.querySelector(".report_entry_text")!.textContent === text)!
            .querySelector<HTMLElement>(".report_entry_metadata")!;
    await vi.waitFor((): void => {
        expect(metadataFor("named day").querySelector(".report_entry_day_name")?.textContent).toBe("Burn Night");
    });
    expect(metadataFor("named day").textContent).toContain("Burn Night Mon, Aug 25, 2025 @ 03:05, Hot Slots");
    expect(metadataFor("named day").querySelector("time")!.title).toBe("Burn Night Mon, 2025-08-25 at 03:05:00 PDT");
    expect(metadataFor("unnamed day").querySelector("time")!.title).toBe("Wed, 2025-08-27 at 11:00:00 PDT");
    expect(metadataFor("late that night").querySelector(".report_entry_day_name")?.textContent).toBe("Burn Night");
    expect(metadataFor("unnamed day").querySelector(".report_entry_day_name")).toBeNull();
});

// Attach a file to each of the three entries the incident page merges together:
// the incident's own, one from an attached field report, and one from an
// attached visit.
function attachFilesToEveryEntrySource(): void {
    serverIncident.report_entries![1]!.attachment = { name: "incident.jpg", previewable: true };
    serverFieldReports[0]!.report_entries![0]!.attachment = { name: "fr.jpg", previewable: true };
    serverVisits[0]!.report_entries![0]!.attachment = { name: "visit.jpg", previewable: true };
}

// Find the Preview or Download link on the report entry with the given text.
function attachmentLink(entryText: string, label: string): HTMLAnchorElement {
    const entry = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry")]
        .find((e: HTMLDivElement): boolean => e.querySelector(".report_entry_text")!.textContent === entryText);
    if (entry == null) {
        throw new Error(`no report entry reading "${entryText}"`);
    }
    const link = [...entry.querySelectorAll("a")]
        .find((a: HTMLAnchorElement): boolean => (a.textContent ?? "").includes(label));
    if (link == null) {
        throw new Error(`no ${label} link on the "${entryText}" entry`);
    }
    return link;
}

// Every entry on the incident page has its attachment stored under the record
// it came from, which is not necessarily the incident being viewed.
test("Download links each entry's attachment to the record that owns it", async (): Promise<void> => {
    attachFilesToEveryEntrySource();
    await initIncidentPage();

    expect(attachmentLink("Dust storm at the Man", "Download").getAttribute("href"))
        .toBe("/ims/api/events/2025/incidents/1/attachments/2?download=true");
    expect(attachmentLink("from the field", "Download").getAttribute("href"))
        .toBe("/ims/api/events/2025/field_reports/7/attachments/21?download=true");
    expect(attachmentLink("visit note", "Download").getAttribute("href"))
        .toBe("/ims/api/events/2025/visits/2/attachments/31?download=true");
});

test("Preview links each entry's attachment to the record that owns it", async (): Promise<void> => {
    attachFilesToEveryEntrySource();
    await initIncidentPage();

    const incidentPreview = attachmentLink("Dust storm at the Man", "Preview");
    expect(incidentPreview.getAttribute("href")).toBe("/ims/api/events/2025/incidents/1/attachments/2");
    // Preview opens the file in a new tab rather than saving it.
    expect(incidentPreview.target).toBe("_blank");

    expect(attachmentLink("from the field", "Preview").getAttribute("href"))
        .toBe("/ims/api/events/2025/field_reports/7/attachments/21");
    expect(attachmentLink("visit note", "Preview").getAttribute("href"))
        .toBe("/ims/api/events/2025/visits/2/attachments/31");
});

test("a non-previewable attachment offers Download only", async (): Promise<void> => {
    attachFilesToEveryEntrySource();
    serverVisits[0]!.report_entries![0]!.attachment = { name: "visit.bin", previewable: false };
    await initIncidentPage();

    const visitEntry = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry")]
        .find((e: HTMLDivElement): boolean => e.querySelector(".report_entry_text")!.textContent === "visit note")!;
    const labels = [...visitEntry.querySelectorAll("a")]
        .map((a: HTMLAnchorElement): string => a.textContent ?? "");
    expect(labels.some((t: string): boolean => t.includes("Download"))).toBe(true);
    expect(labels.some((t: string): boolean => t.includes("Preview"))).toBe(false);
});

test("an entry with no attachment gets no Preview or Download link", async (): Promise<void> => {
    await initIncidentPage();

    const labels = [...document.querySelectorAll<HTMLElement>("#report_entries .report_entry :is(a, button)")]
        .map((e: HTMLElement): string => e.textContent ?? "");
    expect(labels.some((t: string): boolean => t.includes("Download") || t.includes("Preview"))).toBe(false);
});

test("linked incidents are drawn with links and metadata", async (): Promise<void> => {
    await initIncidentPage();

    const linked = [...document.querySelectorAll<HTMLElement>("#linked_incidents .list-group-item")];
    expect(linked.length).toBe(1);
    expect(linked[0]!.dataset["eventName"]).toBe("2025");
    expect(linked[0]!.dataset["incidentNumber"]).toBe("5");
    const link = linked[0]!.querySelector("a")!;
    expect(link.textContent).toBe("IMS 2025 #5: Related");
    expect(link.getAttribute("href")).toBe("/ims/app/events/2025/incidents/5");
});

test("an unauthorized user sees an error and no incident", async (): Promise<void> => {
    serverEventAccess.readIncidents = false;
    await initIncidentPage();

    expect(document.getElementById("error_text")!.textContent).toContain(
        `not currently authorized to view Incidents in Event "2025"`);
    expect(inputValue("incident_number")).toBe("");
});

test("editing the summary sends the edit and reloads the incident", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Bigger dust storm";
    await page.editIncidentSummary();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { summary: "Bigger dust storm", number: 1 },
    ]);
    expect(summary.classList.contains("is-valid")).toBe(true);
});

test("editState warns when closing an incident that has no incident types", async (): Promise<void> => {
    serverIncident.incident_type_ids = [];
    const mock = await initIncidentPage();

    const state = document.getElementById("incident_state") as HTMLSelectElement;
    state.value = "closed";
    const done = page.editState();

    expect(await answerDialog("ok")).toContain("Please add an incident type");
    await done;
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { state: "closed", number: 1 },
    ]);
});

test("picking a date in the started flatpickr sends the new time", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const fp = MockFlatpickr.instances.find((f: MockFlatpickr): boolean => f.input.id === "started_datetime")!;
    // The calendar works in the browser's zone, so 05:00 on it is 05:00 in Los Angeles.
    fp.setDate(new Date(2025, 7, 26, 5, 0), true);

    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
            { started: "2025-08-26T12:00:00.000Z", number: 1 },
        ]);
    });
});

test("choosing a known place fills the location name and address", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const name = document.getElementById("incident_location_name") as HTMLInputElement;
    name.value = "Camp Friendly (5:00 & C)";
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: "Camp Friendly", address: "5:00 & C" }, number: 1 },
    ]);

    // Art places get an " (Art)" suffix on the name.
    mock.mockClear();
    name.value = "Trash Fence Gallery (Art) (11:30 & K)";
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: "Trash Fence Gallery (Art)", address: "11:30 & K" }, number: 1 },
    ]);

    // Free-form location names just edit location.name.
    mock.mockClear();
    name.value = "Somewhere odd";
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: "Somewhere odd" }, number: 1 },
    ]);

    mock.mockClear();
    const address = document.getElementById("incident_location_address") as HTMLInputElement;
    address.value = "9:00 & B";
    await page.editLocationAddress();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { address: "9:00 & B" }, number: 1 },
    ]);
});

test("the location address input is rewritten with the server's normalized address", async (): Promise<void> => {
    const mock = await initIncidentPage((url: string, init?: RequestInit): Response|undefined => {
        const body = init?.body != null ? JSON.parse(init.body as string) : null;
        if (body?.location?.address != null) {
            // Stand in for the server's address normalization.
            serverIncident.location = { ...serverIncident.location, address: "7:00 & E" };
        }
        return incidentRoutes(url, init);
    });

    // Type into the field and save it without leaving it, as pressing Enter does.
    const address = document.getElementById("incident_location_address") as HTMLInputElement;
    address.focus();
    address.value = "7+e";
    address.dispatchEvent(new Event("input", { bubbles: true }));
    await page.editLocationAddress();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { address: "7+e" }, number: 1 },
    ]);
    expect(address.value).toBe("7:00 & E");
});

test("addRanger fuzzy-matches handles and posts to the rangers endpoint", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const rangerAdd = document.getElementById("ranger_add") as HTMLInputElement;
    rangerAdd.value = "  tULSa ";
    await page.addRanger();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1/rangers/Tulsa")).toEqual([
        { handle: "Tulsa" },
    ]);
    expect(rangerAdd.value).toBe("");
    expect(rangerAdd.disabled).toBe(false);

    // A Ranger who is already on the incident isn't re-added.
    mock.mockClear();
    rangerAdd.value = "Hot Slots";
    await page.addRanger();
    expect(mock.mock.calls.length).toBe(0);
    expect(rangerAdd.value).toBe("");

    // Nor is a handle that doesn't exist.
    rangerAdd.value = "nobody";
    await page.addRanger();
    expect(mock.mock.calls.length).toBe(0);
});

test("removeRanger and setRangerRole hit the per-Ranger endpoint", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const toolLi = document.querySelector<HTMLLIElement>('#incident_rangers_list li[data-ranger-handle="Tool"]')!;
    page.removeRanger(toolLi.querySelector("button")!);
    await vi.waitFor((): void => {
        const del = mock.mock.calls.find(
            ([url, init]): boolean =>
                url === "/ims/api/events/2025/incidents/1/rangers/Tool" && init?.method === "DELETE");
        expect(del).toBeDefined();
    });

    const roleInput = toolLi.querySelector("input")!;
    roleInput.value = "medic";
    await page.setRangerRole(roleInput);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1/rangers/Tool")).toEqual([
        { handle: "Tool", role: "medic" },
    ]);
    expect(roleInput.classList.contains("is-valid")).toBe(true);
});

// The rows of one of the on-duty dialog's lists, as "handle|detail|checked|hidden",
// or "[label]|checked|hidden" for a group heading, with "mixed" for a pod whose
// members are only partly checked.
function onDutyRows(listId: string = "on_duty_list"): string[] {
    return Array.from(document.querySelectorAll<HTMLLIElement>(`#${listId} li`)).map((li: HTMLLIElement): string => {
        if (li.dataset["groupHeader"] != null) {
            const input = li.querySelector("input");
            return [
                `[${li.querySelector(".on-duty-group-label")!.textContent}]`,
                input == null ? "" : input.indeterminate ? "mixed" : input.checked ? "checked" : "",
                li.classList.contains("hidden") ? "hidden" : "",
            ].join("|");
        }
        return [
            li.querySelector(".on-duty-handle")!.textContent,
            li.querySelector(".on-duty-position")!.textContent,
            li.querySelector("input")!.checked ? "checked" : "",
            li.classList.contains("hidden") ? "hidden" : "",
        ].join("|");
    });
}

function setOnDutyChecked(handle: string, checked: boolean): void {
    const checkbox = document.querySelector<HTMLInputElement>(`#onDutyModal li[data-handle="${handle}"] input`)!;
    checkbox.checked = checked;
    change(checkbox);
}

function setOnDutyPodChecked(podID: number, checked: boolean): void {
    const checkbox = document.querySelector<HTMLInputElement>(`#onDutyModal li[data-group-header="${podID}"] input`)!;
    checkbox.checked = checked;
    change(checkbox);
}

const shiftPod: ims.OnDutyPod = { id: 1, type: "shift", transport: "bicycle", location: "3:00 & C" };
const alphaPod: ims.OnDutyPod = { id: 2, type: "alpha", transport: "foot" };

function podOnDuty(): ims.OnDutyRanger[] {
    return [
        { handle: "Bucket", position: "Dirt", pod: alphaPod },
        { handle: "Hot Slots", position: "Dirt", pod: shiftPod },
        { handle: "Tool", position: "Green Dot" },
        { handle: "Tulsa", position: "Dirt" },
        { handle: "Zebra", position: "Echelon Field", pod: shiftPod },
    ];
}

function onDutySubmit(): HTMLButtonElement {
    return document.getElementById("on_duty_submit") as HTMLButtonElement;
}

// The as-of times the dialog asked the server about, oldest first.
function onDutyRequestTimes(mock: ReturnType<typeof mockFetch>): string[] {
    return requestsMatching(mock, /\/on_duty\?at=/)
        .map((r: RecordedRequest): string => decodeURIComponent(r.url.split("?at=")[1]!));
}

function onDutyPicker(): MockFlatpickr {
    return MockFlatpickr.instances.find((f: MockFlatpickr): boolean => f.input.id === "on_duty_at")!;
}

test("the On duty button shows when the directory knows who's on duty", async (): Promise<void> => {
    await initIncidentPage();
    expect(document.getElementById("on_duty_add")!.classList.contains("hidden")).toBe(false);
});

test("the On duty button stays hidden when the directory has no timesheet", async (): Promise<void> => {
    serverOnDutyAvailable = false;
    await initIncidentPage();
    expect(document.getElementById("on_duty_add")!.classList.contains("hidden")).toBe(true);
});

test("the On duty button stays hidden from a reader who can't edit the incident", async (): Promise<void> => {
    serverEventAccess.writeIncidents = false;
    await initIncidentPage();
    expect(document.getElementById("on_duty_add")!.classList.contains("hidden")).toBe(true);
});

test("the on-duty dialog opens at the incident's start, checking the Rangers already on it", async (): Promise<void> => {
    const mock = await initIncidentPage();
    document.getElementById("on_duty_add")!.click();
    await vi.waitFor((): void => {
        expect(onDutyRows().length).toBe(4);
    });

    expect((document.getElementById("onDutyModal") as HTMLDialogElement).open).toBe(true);
    expect(onDutyRequestTimes(mock)).toEqual(["2025-08-25T10:00:00.000Z"]);
    expect(inputValue("alt_on_duty_at")).toBe("Mon, Aug 25, 2025 @ 03:00");
    expect((document.getElementById("onduty_link") as HTMLAnchorElement).href).toBe(
        "https://ranger-clubhouse.burningman.org/timesheets/on-duty?duty_date=2025-08-25+03%3A00",
    );
    expect((document.getElementById("cruise_direction_link") as HTMLAnchorElement).href).toBe(
        "https://ranger-clubhouse.burningman.org/shift-operations/cruise-direction?date=2025-08-25+03%3A00",
    );
    expect(onDutyRows()).toEqual([
        "Hot Slots (on Incident)|Dirt|checked|",
        "Tulsa|Dirt||",
        "Zebra|Echelon Field||",
        "Tool (on Incident)|Green Dot|checked|",
    ]);
    // Everyone on the incident was on duty then.
    expect(onDutyRows("on_duty_other_list")).toEqual([]);
    expect(document.getElementById("on_duty_other_heading")!.classList.contains("hidden")).toBe(true);
    expect(onDutySubmit().textContent).toBe("No changes");
    expect(onDutySubmit().disabled).toBe(true);
});

test("the on-duty picker's calendar sits in the dialog, below its input or above it", async (): Promise<void> => {
    await initIncidentPage();
    const fp = onDutyPicker();
    const config = fp.config as typeof fp.config & {
        appendTo?: HTMLElement,
        position?: (instance: MockFlatpickr) => void,
    };
    expect(config.appendTo).toBe(document.getElementById("onDutyModal"));
    // The incident's own pickers aren't in a dialog.
    const startedConfig = MockFlatpickr.instances.find(
        (f: MockFlatpickr): boolean => f.input.id === "started_datetime")!.config as typeof config;
    expect(startedConfig.appendTo).toBeUndefined();

    const calendar = document.createElement("div");
    const month = document.createElement("div");
    Object.defineProperty(month, "offsetHeight", { value: 300 });
    calendar.append(month);
    (fp as MockFlatpickr & { calendarContainer: HTMLElement }).calendarContainer = calendar;
    vi.stubGlobal("innerHeight", 768);

    // There's room below the input.
    vi.spyOn(fp.altInput, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 100, 200, 30));
    config.position!(fp);
    expect(calendar.style.position).toBe("fixed");
    expect(calendar.style.top).toBe("132px");
    expect(calendar.style.left).toBe("20px");
    expect(calendar.classList.contains("arrowTop")).toBe(true);

    // Near the bottom of the window, it opens upward instead.
    vi.spyOn(fp.altInput, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 600, 200, 30));
    config.position!(fp);
    expect(calendar.style.top).toBe("298px");
    expect(calendar.classList.contains("arrowBottom")).toBe(true);
    expect(calendar.classList.contains("arrowTop")).toBe(false);
});

test("the on-duty dialog opens at now for an incident with no start time", async (): Promise<void> => {
    delete serverIncident.started;
    const mock = await initIncidentPage();
    const before = Date.now();
    await page.showOnDutyRangers();

    const [at] = onDutyRequestTimes(mock);
    expect(Date.parse(at!)).toBeGreaterThanOrEqual(before - 1000);
});

test("Rangers on the incident who weren't on duty then are listed with their roles", async (): Promise<void> => {
    serverOnDuty = [
        { handle: "Hot Slots", position: "Dirt" },
        { handle: "Tulsa", position: "Dirt" },
    ];
    await initIncidentPage();
    await page.showOnDutyRangers();

    expect(onDutyRows()).toEqual([
        "Hot Slots (on Incident)|Dirt|checked|",
        "Tulsa|Dirt||",
    ]);
    expect(onDutyRows("on_duty_other_list")).toEqual([
        "Tool (on Incident)|lead|checked|",
    ]);
    expect(document.getElementById("on_duty_other_heading")!.classList.contains("hidden")).toBe(false);
});

test("Rangers on attached visits are ordinary rows in the on-duty dialog", async (): Promise<void> => {
    serverOnDuty = podOnDuty();
    serverVisits[0] = {
        ...serverVisits[0]!,
        rangers: [{ handle: "Zebra" }, { handle: "Moon Dog", role: "Sitter" }],
    };
    const mock = await initIncidentPage();
    await page.showOnDutyRangers();

    // Zebra is only on the visit, so is unchecked and can be added. Moon Dog
    // wasn't on duty, so isn't listed.
    expect(onDutyRows().slice(0, 3)).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|",
        "Hot Slots (on Incident)|Dirt|checked|",
        "Zebra|Echelon Field||",
    ]);
    expect(onDutyRows("on_duty_other_list")).toEqual([]);

    setOnDutyChecked("Zebra", true);
    expect(onDutySubmit().textContent).toBe("Add 1 Ranger");
    onDutySubmit().click();
    await vi.waitFor((): void => {
        expect(requestsMatching(mock, /\/incidents\/1\/rangers\//).map((r: RecordedRequest): string => r.url))
            .toEqual(["/ims/api/events/2025/incidents/1/rangers/Zebra"]);
    });
});

test("the on-duty dialog's button counts the Rangers to add and remove", async (): Promise<void> => {
    await initIncidentPage();
    await page.showOnDutyRangers();

    setOnDutyChecked("Tulsa", true);
    expect(onDutySubmit().textContent).toBe("Add 1 Ranger");
    expect(onDutySubmit().disabled).toBe(false);

    setOnDutyChecked("Zebra", true);
    expect(onDutySubmit().textContent).toBe("Add 2 Rangers");

    setOnDutyChecked("Tool", false);
    expect(onDutySubmit().textContent).toBe("Add 2, remove 1");

    setOnDutyChecked("Tulsa", false);
    setOnDutyChecked("Zebra", false);
    expect(onDutySubmit().textContent).toBe("Remove 1 Ranger");

    setOnDutyChecked("Hot Slots", false);
    expect(onDutySubmit().textContent).toBe("Remove 2 Rangers");

    setOnDutyChecked("Hot Slots", true);
    setOnDutyChecked("Tool", true);
    expect(onDutySubmit().textContent).toBe("No changes");
    expect(onDutySubmit().disabled).toBe(true);
});

test("changing the as-of time reloads the list and keeps the user's choices", async (): Promise<void> => {
    const mock = await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/on_duty?at=${encodeURIComponent("2025-08-25T15:00:00.000Z")}`) {
            return jsonResponse([
                { handle: "Hot Slots", position: "Echelon Field" },
                { handle: "Tulsa", position: "Green Dot" },
            ]);
        }
        return incidentRoutes(url, init);
    });
    await page.showOnDutyRangers();
    setOnDutyChecked("Tulsa", true);
    setOnDutyChecked("Zebra", true);
    setOnDutyChecked("Hot Slots", false);

    // The calendar works in the browser's zone, so 08:00 on it is 08:00 in Los Angeles.
    onDutyPicker().setDate(new Date(2025, 7, 25, 8, 0), true);
    await vi.waitFor((): void => {
        expect(onDutyRows()).toEqual([
            "Hot Slots (on Incident)|Echelon Field||",
            "Tulsa|Green Dot|checked|",
        ]);
    });
    expect(onDutyRequestTimes(mock)).toEqual(["2025-08-25T10:00:00.000Z", "2025-08-25T15:00:00.000Z"]);
    expect((document.getElementById("onduty_link") as HTMLAnchorElement).href).toBe(
        "https://ranger-clubhouse.burningman.org/timesheets/on-duty?duty_date=2025-08-25+08%3A00",
    );
    expect((document.getElementById("cruise_direction_link") as HTMLAnchorElement).href).toBe(
        "https://ranger-clubhouse.burningman.org/shift-operations/cruise-direction?date=2025-08-25+08%3A00",
    );
    expect(onDutyRows("on_duty_other_list")).toEqual([
        "Tool (on Incident)|lead|checked|",
    ]);
    // Zebra wasn't on duty then, so there's no adding them from here.
    expect(onDutySubmit().textContent).toBe("Add 1, remove 1");
});

test("the Now button reloads the list as of now", async (): Promise<void> => {
    const mock = await initIncidentPage();
    await page.showOnDutyRangers();
    const before = Date.now();

    document.getElementById("on_duty_at_now")!.click();
    await vi.waitFor((): void => {
        expect(onDutyRequestTimes(mock).length).toBe(2);
    });
    // The picker works to the minute.
    expect(Date.parse(onDutyRequestTimes(mock)[1]!)).toBeGreaterThanOrEqual(before - 60_000);
});

test("the on-duty dialog filters both lists on handle, position, or role", async (): Promise<void> => {
    serverOnDuty = [
        { handle: "Hot Slots", position: "Dirt" },
        { handle: "Tulsa", position: "Dirt" },
        { handle: "Zebra", position: "Echelon Field" },
    ];
    await initIncidentPage();
    await page.showOnDutyRangers();
    const filter = document.getElementById("on_duty_filter") as HTMLInputElement;

    filter.value = " DIRT";
    page.filterOnDutyRangers();
    expect(onDutyRows()).toEqual([
        "Hot Slots (on Incident)|Dirt|checked|",
        "Tulsa|Dirt||",
        "Zebra|Echelon Field||hidden",
    ]);
    expect(onDutyRows("on_duty_other_list")).toEqual([
        "Tool (on Incident)|lead|checked|hidden",
    ]);

    filter.value = "lead";
    page.filterOnDutyRangers();
    expect(onDutyRows()).toEqual([
        "Hot Slots (on Incident)|Dirt|checked|hidden",
        "Tulsa|Dirt||hidden",
        "Zebra|Echelon Field||hidden",
    ]);
    expect(onDutyRows("on_duty_other_list")).toEqual([
        "Tool (on Incident)|lead|checked|",
    ]);
});

test("the on-duty dialog lists pods first, then the Rangers in no pod", async (): Promise<void> => {
    serverOnDuty = podOnDuty();
    await initIncidentPage();
    await page.showOnDutyRangers();

    // The shift pod goes above the alpha pod, though Bucket sorts before Hot Slots.
    expect(onDutyRows()).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|",
        "Hot Slots (on Incident)|Dirt|checked|",
        "Zebra|Echelon Field||",
        "[Alpha \u00b7 on foot]||",
        "Bucket|Dirt||",
        "[Not in a pod]||",
        "Tulsa|Dirt||",
        "Tool (on Incident)|Green Dot|checked|",
    ]);
});

test("the on-duty dialog has no Not in a pod heading when everyone is in one", async (): Promise<void> => {
    serverOnDuty = [
        { handle: "Hot Slots", position: "Dirt", pod: shiftPod },
        { handle: "Zebra", position: "Echelon Field", pod: shiftPod },
    ];
    await initIncidentPage();
    await page.showOnDutyRangers();

    expect(onDutyRows()).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|",
        "Hot Slots (on Incident)|Dirt|checked|",
        "Zebra|Echelon Field||",
    ]);
});

test("a pod's checkbox checks and unchecks all its members", async (): Promise<void> => {
    serverOnDuty = podOnDuty();
    await initIncidentPage();
    await page.showOnDutyRangers();

    setOnDutyPodChecked(shiftPod.id, true);
    expect(onDutyRows().slice(0, 3)).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|checked|",
        "Hot Slots (on Incident)|Dirt|checked|",
        "Zebra|Echelon Field|checked|",
    ]);
    expect(onDutySubmit().textContent).toBe("Add 1 Ranger");

    setOnDutyPodChecked(shiftPod.id, false);
    expect(onDutyRows().slice(0, 3)).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]||",
        "Hot Slots (on Incident)|Dirt||",
        "Zebra|Echelon Field||",
    ]);
    expect(onDutySubmit().textContent).toBe("Remove 1 Ranger");

    // Checking the members one at a time updates the pod's checkbox.
    setOnDutyChecked("Zebra", true);
    expect(onDutyRows()[0]).toBe("[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|");
    setOnDutyChecked("Hot Slots", true);
    expect(onDutyRows()[0]).toBe("[Shift \u00b7 bicycle \u00b7 3:00 & C]|checked|");
    expect(onDutySubmit().textContent).toBe("Add 1 Ranger");

    // The other pod is untouched.
    expect(onDutyRows().slice(3, 5)).toEqual([
        "[Alpha \u00b7 on foot]||",
        "Bucket|Dirt||",
    ]);
});

test("the on-duty dialog filters on pods, hiding the headings of empty groups", async (): Promise<void> => {
    serverOnDuty = podOnDuty();
    await initIncidentPage();
    await page.showOnDutyRangers();
    const filter = document.getElementById("on_duty_filter") as HTMLInputElement;

    filter.value = "bicycle";
    page.filterOnDutyRangers();
    expect(onDutyRows()).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|",
        "Hot Slots (on Incident)|Dirt|checked|",
        "Zebra|Echelon Field||",
        "[Alpha \u00b7 on foot]||hidden",
        "Bucket|Dirt||hidden",
        "[Not in a pod]||hidden",
        "Tulsa|Dirt||hidden",
        "Tool (on Incident)|Green Dot|checked|hidden",
    ]);

    filter.value = "tulsa";
    page.filterOnDutyRangers();
    expect(onDutyRows()).toEqual([
        "[Shift \u00b7 bicycle \u00b7 3:00 & C]|mixed|hidden",
        "Hot Slots (on Incident)|Dirt|checked|hidden",
        "Zebra|Echelon Field||hidden",
        "[Alpha \u00b7 on foot]||hidden",
        "Bucket|Dirt||hidden",
        "[Not in a pod]||",
        "Tulsa|Dirt||",
        "Tool (on Incident)|Green Dot|checked|hidden",
    ]);
});

test("the on-duty dialog says when nobody was on duty", async (): Promise<void> => {
    serverOnDuty = [];
    await initIncidentPage();
    await page.showOnDutyRangers();
    const message = document.getElementById("on_duty_message")!;
    expect(message.textContent).toBe("Nobody was on duty then.");
    expect(message.classList.contains("hidden")).toBe(false);
    expect(onDutyRows()).toEqual([]);
    // The Rangers on the incident can still be removed.
    expect(onDutyRows("on_duty_other_list")).toEqual([
        "Hot Slots (on Incident)||checked|",
        "Tool (on Incident)|lead|checked|",
    ]);
});

test("the on-duty dialog shows a load failure", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url.startsWith(`/ims/api/events/${eventName}/on_duty?`)) {
            return problemResponse("directory is down", 500);
        }
        return incidentRoutes(url, init);
    });
    await page.showOnDutyRangers();
    expect(document.getElementById("on_duty_message")!.textContent).toContain("Failed to load on-duty Rangers");
    expect(onDutyRows()).toEqual([]);
    expect(onDutyRows("on_duty_other_list")).toEqual([]);
});

test("applying adds Rangers with their position as the role, and removes the unchecked", async (): Promise<void> => {
    const mock = await initIncidentPage();
    await page.showOnDutyRangers();
    setOnDutyChecked("Tulsa", true);
    setOnDutyChecked("Zebra", true);
    setOnDutyChecked("Tool", false);

    onDutySubmit().click();
    await vi.waitFor((): void => {
        expect(requestsMatching(mock, /\/incidents\/1\/rangers\//)).toEqual([
            { method: "POST", url: "/ims/api/events/2025/incidents/1/rangers/Tulsa" },
            { method: "POST", url: "/ims/api/events/2025/incidents/1/rangers/Zebra" },
            { method: "DELETE", url: "/ims/api/events/2025/incidents/1/rangers/Tool" },
        ]);
    });
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1/rangers/Tulsa")).toEqual([
        { handle: "Tulsa", role: "Dirt" },
    ]);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1/rangers/Zebra")).toEqual([
        { handle: "Zebra", role: "Echelon Field" },
    ]);
    expect((document.getElementById("onDutyModal") as HTMLDialogElement).open).toBe(false);
});

test("applying removes a Ranger from the not-on-duty list", async (): Promise<void> => {
    serverOnDuty = [];
    const mock = await initIncidentPage();
    await page.showOnDutyRangers();
    setOnDutyChecked("Tool", false);

    await page.applyOnDutyChanges();
    expect(requestsMatching(mock, /\/incidents\/1\/rangers\//)).toEqual([
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/rangers/Tool" },
    ]);
});

test("applying skips changes someone else made while the dialog was open", async (): Promise<void> => {
    const mock = await initIncidentPage();
    await page.showOnDutyRangers();
    setOnDutyChecked("Tulsa", true);
    setOnDutyChecked("Zebra", true);
    setOnDutyChecked("Tool", false);
    setOnDutyChecked("Hot Slots", false);

    // An incident broadcast brings in Tulsa, with a role of their own, and
    // takes Tool off.
    serverIncident.rangers = [{ handle: "Hot Slots" }, { handle: "Tulsa", role: "medic" }];
    const channel = new BroadcastChannel("incident_update");
    channel.postMessage({ event_id: eventId, incident_number: 1 });
    await vi.waitFor((): void => {
        expect(document.querySelector('#incident_rangers_list li[data-ranger-handle="Tulsa"]')).not.toBeNull();
    });
    channel.close();

    await page.applyOnDutyChanges();
    expect(requestsMatching(mock, /\/incidents\/1\/rangers\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/1/rangers/Zebra" },
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/rangers/Hot%20Slots" },
    ]);
});

test("adding on-duty Rangers to a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);
    await page.showOnDutyRangers();
    setOnDutyChecked("Tulsa", true);

    await page.applyOnDutyChanges();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents")).toEqual([{ state: "new", priority: 3 }]);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/42/rangers/Tulsa")).toEqual([
        { handle: "Tulsa", role: "Dirt" },
    ]);
});

test("failures to add or remove Rangers are reported by handle", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/incidents/1/rangers/Zebra`) {
            return problemResponse("no such Ranger", 400);
        }
        if (url === `/ims/api/events/${eventName}/incidents/1/rangers/Tool`) {
            return problemResponse("database is down", 500);
        }
        return incidentRoutes(url, init);
    });
    await page.showOnDutyRangers();
    setOnDutyChecked("Tulsa", true);
    setOnDutyChecked("Zebra", true);
    setOnDutyChecked("Tool", false);
    setOnDutyChecked("Hot Slots", false);

    await page.applyOnDutyChanges();
    const errorText = document.getElementById("error_text")!.textContent!;
    expect(errorText).toContain("Failed to add Rangers: Zebra");
    expect(errorText).toContain("Failed to remove Rangers: Tool");
    expect(errorText).not.toContain("Tulsa");
    expect(errorText).not.toContain("Hot Slots");
});

test("addIncidentType and removeIncidentType hit the per-type endpoint", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const typeAdd = document.getElementById("incident_type_add") as HTMLInputElement;
    typeAdd.value = " lost child ";
    await page.addIncidentType();
    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/1/incident_types/2" },
    ]);
    expect(typeAdd.value).toBe("");
    expect(typeAdd.disabled).toBe(false);
    // No whole-list edit was sent alongside it.
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([]);

    mock.mockClear();
    const junkLi = document.querySelector<HTMLLIElement>('#incident_types_list li[data-incident-type-id="1"]')!;
    await page.removeIncidentType(junkLi.querySelector("button")!);
    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/incident_types/1" },
    ]);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([]);

    // A type already on the incident isn't re-added, and an unknown name sends
    // nothing at all.
    mock.mockClear();
    typeAdd.value = "Lost Child";
    await page.addIncidentType();
    typeAdd.value = "no such type";
    await page.addIncidentType();
    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([]);
});

// The bug these endpoints exist to kill: clicking two X buttons before the page
// redraws used to send two whole lists, each computed from the same snapshot, so
// the second request put back the type the first had just removed.
test("two rapid type removals both stick", async (): Promise<void> => {
    serverIncident.incident_type_ids = [1, 2];
    const mock = await initIncidentPage();

    const list = document.getElementById("incident_types_list")!;
    const junkX = list.querySelector<HTMLButtonElement>('li[data-incident-type-id="1"] button')!;
    const lostChildX = list.querySelector<HTMLButtonElement>('li[data-incident-type-id="2"] button')!;

    // Both clicks land before either response is handled.
    const first = page.removeIncidentType(junkX);
    const second = page.removeIncidentType(lostChildX);
    await Promise.all([first, second]);

    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/incident_types/1" },
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/incident_types/2" },
    ]);
    // Neither removal resurrected the other's type.
    expect(serverIncident.incident_type_ids).toEqual([]);
});

test("Add Entry posts the new entry and clears the textarea", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const textarea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    const submit = document.getElementById("report_entry_submit")!;
    textarea.value = "saw a thing";
    change(textarea);
    expect(submit.classList.contains("disabled")).toBe(false);

    submit.click();
    await vi.waitFor((): void => {
        expect(textarea.value).toBe("");
    });
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { report_entries: [{ text: "saw a thing", id: -1 }], number: 1 },
    ]);
    expect(submit.classList.contains("disabled")).toBe(true);
});

function pressEnterInEntryBox(modifiers: KeyboardEventInit): void {
    const textarea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...modifiers }));
}

test("Cmd+Enter submits the entry on a Mac, and Ctrl+Enter doesn't", async (): Promise<void> => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const mock = await initIncidentPage();
    const textarea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    textarea.value = "saw a thing";
    change(textarea);

    const submit = document.getElementById("report_entry_submit")!;

    // Submitting disables the button straight away, before anything posts.
    pressEnterInEntryBox({ ctrlKey: true });
    expect(submit.classList.contains("disabled")).toBe(false);

    pressEnterInEntryBox({ metaKey: true });
    expect(submit.classList.contains("disabled")).toBe(true);
    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
            { report_entries: [{ text: "saw a thing", id: -1 }], number: 1 },
        ]);
    });
});

test("Ctrl+Enter submits the entry off a Mac, and Cmd+Enter doesn't", async (): Promise<void> => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    const mock = await initIncidentPage();
    const textarea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    textarea.value = "saw a thing";
    change(textarea);

    const submit = document.getElementById("report_entry_submit")!;

    // Submitting disables the button straight away, before anything posts.
    pressEnterInEntryBox({ metaKey: true });
    expect(submit.classList.contains("disabled")).toBe(false);

    pressEnterInEntryBox({ ctrlKey: true });
    expect(submit.classList.contains("disabled")).toBe(true);
    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
            { report_entries: [{ text: "saw a thing", id: -1 }], number: 1 },
        ]);
    });
});

test("the strike button strikes a report entry", async (): Promise<void> => {
    const mock = await initIncidentPage();

    // The non-system incident entry (id 2) gets a Strike button.
    const userEntry = document.querySelector<HTMLDivElement>("#report_entries .report_entry_user")!;
    const strike = userEntry.querySelector("button")!;
    expect(strike.textContent).toBe("Strike");
    strike.click();

    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/incidents/1/report_entries/2")).toEqual([
            { stricken: true },
        ]);
    });
});

test("attachFieldReport and detachFieldReport use the field report action URLs", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    select.value = "FR#8";
    await page.attachFieldReport();
    const attach = mock.mock.calls.find(
        ([url]): boolean =>
            url === "/ims/api/events/2025/field_reports/8?action=attach&incident=1");
    expect(attach).toBeDefined();

    const frLi = document.querySelector<HTMLLIElement>('#attached_field_reports li[data-fr-number="7"]')!;
    await page.detachFieldReport(frLi.querySelector("button")!);
    const detach = mock.mock.calls.find(
        ([url]): boolean =>
            url === "/ims/api/events/2025/field_reports/7?action=detach&incident=1");
    expect(detach).toBeDefined();
});

test("visits attach and detach through the visits endpoint", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    select.value = "VS#3";
    await page.attachFieldReport();
    expect(postedBodies(mock, "/ims/api/events/2025/visits/3")).toEqual([
        { event: "2025", number: 3, incident: 1 },
    ]);

    mock.mockClear();
    const visitLi = document.querySelector<HTMLLIElement>('#attached_field_reports li[data-visit-number="2"]')!;
    await page.detachFieldReport(visitLi.querySelector("button")!);
    expect(postedBodies(mock, "/ims/api/events/2025/visits/2")).toEqual([
        { event: "2025", number: 2, incident: 0 },
    ]);
});

test("linkIncident links incidents in other events and rejects bad input", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const input = document.getElementById("linked_incident_add") as HTMLInputElement;
    input.value = "2015#2";
    await page.linkIncident(input);
    expect(requestsMatching(mock, /\/incidents\/\d+\/linked_incidents\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/1/linked_incidents/2015/2" },
    ]);
    expect(input.value).toBe("");
    // The pre-existing link was left alone rather than resent as part of a list.
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([]);

    // An unknown event name is an error and sends nothing.
    mock.mockClear();
    input.value = "nowhere#3";
    await page.linkIncident(input);
    expect(mock.mock.calls.length).toBe(0);
    expect(document.getElementById("error_text")!.textContent).toContain("no Event for name 'nowhere'");

    // Linking the incident to itself is rejected.
    input.value = "1";
    await page.linkIncident(input);
    expect(mock.mock.calls.length).toBe(0);
    expect(document.getElementById("error_text")!.textContent).toContain("No valid other incidents");

    // So is an incident number that isn't a number, rather than sending #0.
    mock.mockClear();
    input.value = "2015#abc";
    await page.linkIncident(input);
    expect(mock.mock.calls.length).toBe(0);
    expect(document.getElementById("error_text")!.textContent).toContain("Invalid Incident number");

    // An emptied field is a cancel, not a request to link anything.
    mock.mockClear();
    input.value = "";
    await page.linkIncident(input);
    expect(mock.mock.calls.length).toBe(0);
});

test("a batched link input sends one request per entry, in order", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const input = document.getElementById("linked_incident_add") as HTMLInputElement;
    input.value = "7, 2015#2, #9";
    await page.linkIncident(input);

    expect(requestsMatching(mock, /\/incidents\/\d+\/linked_incidents\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/1/linked_incidents/2025/7" },
        { method: "POST", url: "/ims/api/events/2025/incidents/1/linked_incidents/2015/2" },
        { method: "POST", url: "/ims/api/events/2025/incidents/1/linked_incidents/2025/9" },
    ]);
    expect(input.value).toBe("");
});

test("unlinkIncident removes just the one linked incident", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const linkedLi = document.querySelector<HTMLElement>('#linked_incidents [data-incident-number="5"]')!;
    await page.unlinkIncident(linkedLi.querySelector("button")!);
    expect(requestsMatching(mock, /\/incidents\/\d+\/linked_incidents\//)).toEqual([
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/linked_incidents/2025/5" },
    ]);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([]);
    expect(serverIncident.linked_incidents).toEqual([]);
});

test("a summary edit and a type removal don't conflict", async (): Promise<void> => {
    const mock = await initIncidentPage();

    // Both mutations go through one chain, so their reloads can't race.
    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Bigger dust storm";
    const junkLi = document.querySelector<HTMLLIElement>('#incident_types_list li[data-incident-type-id="1"]')!;
    await Promise.all([
        page.editIncidentSummary(),
        page.removeIncidentType(junkLi.querySelector("button")!),
    ]);

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { summary: "Bigger dust storm", number: 1 },
    ]);
    expect(document.getElementById("error_text")!.textContent).toBe("");
    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([
        { method: "DELETE", url: "/ims/api/events/2025/incidents/1/incident_types/1" },
    ]);
});

test("a new incident is created on the first edit and adopts the server's number", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage();

    expect(inputValue("incident_number")).toBe("(new)");
    expect(document.title).toBe("New Incident | 2025");

    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Fresh incident";
    await page.editIncidentSummary();

    // Creation fills in the required state/priority fields.
    expect(postedBodies(mock, "/ims/api/events/2025/incidents")).toEqual([
        { summary: "Fresh incident", state: "new", priority: 3 },
    ]);
    await vi.waitFor((): void => {
        expect(inputValue("incident_number")).toBe("42");
    });
    expect(window.location.pathname).toBe("/ims/app/events/2025/incidents/42");
});

test("an incident broadcast for this incident reloads it", async (): Promise<void> => {
    await initIncidentPage();

    serverIncident.summary = "Updated by someone else";
    const channel = new BroadcastChannel("incident_update");
    channel.postMessage({ event_id: eventId, incident_number: 1 });

    await vi.waitFor((): void => {
        expect(inputValue("incident_summary")).toBe("Updated by someone else");
    });
    channel.close();
});

test("a broadcast redraw does not clobber a field the user is typing in", async (): Promise<void> => {
    await initIncidentPage();

    // The user is mid-typing in the location name field.
    const locationName = document.getElementById("incident_location_name") as HTMLInputElement;
    locationName.focus();
    locationName.value = "Camp Half-Typed";
    locationName.dispatchEvent(new Event("input", { bubbles: true }));

    // Meanwhile another client updates the incident, broadcasting a reload.
    serverIncident.summary = "Updated by someone else";
    const channel = new BroadcastChannel("incident_update");
    channel.postMessage({ event_id: eventId, incident_number: 1 });

    // The redraw applied the remote change to the unfocused summary field...
    await vi.waitFor((): void => {
        expect(inputValue("incident_summary")).toBe("Updated by someone else");
    });
    // ...but left the focused field's in-progress text alone.
    expect(locationName.value).toBe("Camp Half-Typed");
    channel.close();
});

test("a field report broadcast refreshes that one field report", async (): Promise<void> => {
    await initIncidentPage();

    // FR#8 got attached to this incident elsewhere.
    serverFieldReports[1] = { number: 8, incident: 1, summary: "Now attached", report_entries: [] };
    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 8 });

    await vi.waitFor((): void => {
        expect(document.querySelector('#attached_field_reports li[data-fr-number="8"]')).not.toBeNull();
    });
    channel.close();
});

test("a visit broadcast refreshes that one visit", async (): Promise<void> => {
    await initIncidentPage();
    expect(document.querySelector('#attached_field_reports li[data-visit-number="3"]')).toBeNull();

    // VS#3 got attached to this incident elsewhere.
    serverVisits[1] = { number: 3, incident: 1, guest_preferred_name: "Wanderer", report_entries: [] };
    const channel = new BroadcastChannel("visit_update");
    channel.postMessage({ event_id: eventId, visit_number: 3 });

    await vi.waitFor((): void => {
        expect(document.querySelector('#attached_field_reports li[data-visit-number="3"]')).not.toBeNull();
    });
    channel.close();
});

test("update_all broadcasts reload every field report and visit", async (): Promise<void> => {
    await initIncidentPage();

    serverFieldReports[1] = { number: 8, incident: 1, summary: "Now attached", report_entries: [] };
    serverVisits[1] = { number: 3, incident: 1, guest_preferred_name: "Wanderer", report_entries: [] };
    const frChannel = new BroadcastChannel("field_report_update");
    const visitChannel = new BroadcastChannel("visit_update");
    frChannel.postMessage({ update_all: true });
    visitChannel.postMessage({ update_all: true });

    await vi.waitFor((): void => {
        expect(document.querySelector('#attached_field_reports li[data-fr-number="8"]')).not.toBeNull();
        expect(document.querySelector('#attached_field_reports li[data-visit-number="3"]')).not.toBeNull();
    });
    frChannel.close();
    visitChannel.close();
});

test("a reader who can't see visits still sees the attached field reports", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/visits` && init?.body == null) {
            return problemResponse("Forbidden", 403);
        }
        return incidentRoutes(url, init);
    });

    expect(document.querySelector('#attached_field_reports li[data-fr-number="7"]')).not.toBeNull();
    expect(document.querySelector('#attached_field_reports li[data-visit-number="2"]')).toBeNull();
    expect(document.getElementById("error_info")!.classList.contains("hidden")).toBe(true);
});

test("a reader who can't see field reports still sees the attached visits", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/field_reports` && init?.body == null) {
            return problemResponse("Forbidden", 403);
        }
        return incidentRoutes(url, init);
    });

    expect(document.querySelector('#attached_field_reports li[data-visit-number="2"]')).not.toBeNull();
    expect(document.querySelector('#attached_field_reports li[data-fr-number="7"]')).toBeNull();
    expect(document.getElementById("error_info")!.classList.contains("hidden")).toBe(true);
});

test("a broadcast for a field report the reader can't see leaves the list alone", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/field_reports?number=9` && init?.body == null) {
            return problemResponse("Forbidden", 403);
        }
        return incidentRoutes(url, init);
    });
    const consoleError = vi.spyOn(console, "error");

    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 9 });

    await vi.waitFor((): void => {
        expect(consoleError).toHaveBeenCalledWith("Got a 403 looking up field report 9");
    });
    expect(document.querySelector('#attached_field_reports li[data-fr-number="7"]')).not.toBeNull();
    expect(document.getElementById("error_info")!.classList.contains("hidden")).toBe(true);
    channel.close();
});

test("a broadcast for a visit the reader can't see leaves the list alone", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/visits?number=9` && init?.body == null) {
            return problemResponse("Forbidden", 403);
        }
        return incidentRoutes(url, init);
    });
    const consoleError = vi.spyOn(console, "error");

    const channel = new BroadcastChannel("visit_update");
    channel.postMessage({ event_id: eventId, visit_number: 9 });

    await vi.waitFor((): void => {
        expect(consoleError).toHaveBeenCalledWith("Got a 403 looking up visit 9");
    });
    expect(document.querySelector('#attached_field_reports li[data-visit-number="2"]')).not.toBeNull();
    expect(document.getElementById("error_info")!.classList.contains("hidden")).toBe(true);
    channel.close();
});

test("a broadcast for a field report that fails to load shows an error", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/field_reports?number=9` && init?.body == null) {
            return problemResponse("database on fire", 500);
        }
        return incidentRoutes(url, init);
    });

    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 9 });

    await vi.waitFor((): void => {
        expect(document.getElementById("error_text")!.textContent).toContain("Failed to load field report 9");
    });
    channel.close();
});

test("a broadcast for a visit that fails to load shows an error", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/visits?number=9` && init?.body == null) {
            return problemResponse("database on fire", 500);
        }
        return incidentRoutes(url, init);
    });

    const channel = new BroadcastChannel("visit_update");
    channel.postMessage({ event_id: eventId, visit_number: 9 });

    await vi.waitFor((): void => {
        expect(document.getElementById("error_text")!.textContent).toContain("Failed to load visit 9");
    });
    channel.close();
});

test("a failed edit reloads the incident and shows the error", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/incidents/1` && init?.body != null) {
            return problemResponse("database on fire", 500);
        }
        return incidentRoutes(url, init);
    });

    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Not a dust storm";
    await page.editIncidentSummary();

    expect(document.getElementById("error_text")!.textContent).toContain("Failed to apply edit");
    expect(summary.value).toBe("Dust storm");
    expect(summary.classList.contains("is-invalid")).toBe(true);
});

test("creating an incident without a number in the response shows an error", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/incidents` && init?.body != null) {
            return new Response(null, { status: 201 });
        }
        return incidentRoutes(url, init);
    });

    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Fresh incident";
    await page.editIncidentSummary();

    expect(document.getElementById("error_text")!.textContent).toContain("No IMS-Incident-Number header provided");
    expect(inputValue("incident_number")).toBe("(new)");
});

test("creating an incident with a non-integer number in the response shows an error", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === `/ims/api/events/${eventName}/incidents` && init?.body != null) {
            return new Response(null, { status: 201, headers: { "IMS-Incident-Number": "forty-two" } });
        }
        return incidentRoutes(url, init);
    });

    const summary = document.getElementById("incident_summary") as HTMLInputElement;
    summary.value = "Fresh incident";
    await page.editIncidentSummary();

    expect(document.getElementById("error_text")!.textContent).toContain("Non-integer IMS-Incident-Number header provided");
    expect(inputValue("incident_number")).toBe("(new)");
});

test("the strike button on a field report's entry strikes it through the field report", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const entry = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry_merged")]
        .find((e: HTMLDivElement): boolean => (e.textContent ?? "").includes("from the field"))!;
    entry.querySelector("button")!.click();

    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/field_reports/7/report_entries/21")).toEqual([
            { stricken: true },
        ]);
    });
});

test("the strike button on a visit's entry strikes it through the visit", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const entry = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry_merged")]
        .find((e: HTMLDivElement): boolean => (e.textContent ?? "").includes("visit note"))!;
    entry.querySelector("button")!.click();

    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/visits/2/report_entries/31")).toEqual([
            { stricken: true },
        ]);
    });
});

test("a failed strike on a visit's entry shows an error", async (): Promise<void> => {
    await initIncidentPage((url: string, init?: RequestInit): Response | undefined => {
        if (url === "/ims/api/events/2025/visits/2/report_entries/31") {
            return problemResponse("strike refused", 500);
        }
        return incidentRoutes(url, init);
    });

    const entry = [...document.querySelectorAll<HTMLDivElement>("#report_entries .report_entry_merged")]
        .find((e: HTMLDivElement): boolean => (e.textContent ?? "").includes("visit note"))!;
    entry.querySelector("button")!.click();

    await vi.waitFor((): void => {
        expect(document.getElementById("error_text")!.textContent).toContain("Failed to set report entry strike status");
    });
});

test("keyboard shortcuts toggle history and jump to the entry box", async (): Promise<void> => {
    await initIncidentPage();

    const checkbox = document.getElementById("history_checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "h", bubbles: true }));
    expect(checkbox.checked).toBe(true);
    expect(document.getElementById("report_entries")!.classList.contains("hide-history")).toBe(false);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(document.activeElement!.id).toBe("report_entry_add");
});

// Routes for the Go to... modal's lookups: #5 exists, #99 doesn't. The other
// event, 2015, has Incidents #1 and #5.
function jumpRoutes(url: string, init?: RequestInit): Response | undefined {
    switch (url) {
        case `/ims/api/events/${eventName}/incidents/5`:
            return jsonResponse({ number: 5, event: eventName, state: "on_hold", summary: "Lost bike" });
        case `/ims/api/events/${eventName}/incidents/99`:
            return problemResponse("Incident not found", 404);
        case `/ims/api/events/${eventName}/field_reports/5`:
            return jsonResponse({
                number: 5, event: eventName, summary: "A field report",
                report_entries: [{ id: 1, author: "Tool", text: "field note", system_entry: false }],
            });
        case `/ims/api/events/${eventName}/field_reports/99`:
            return problemResponse("Field report not found", 404);
        case `/ims/api/events/${eventName}/field_reports/7`:
            return problemResponse("The requestor does not have permission to access this particular Field Report", 403);
        case `/ims/api/events/${eventName}/visits/5`:
            return jsonResponse({ number: 5, event: eventName, guest_preferred_name: "Stardust" });
        case `/ims/api/events/${eventName}/visits/99`:
            return problemResponse("Visit not found", 404);
        case "/ims/api/events/2015/incidents/1":
            return jsonResponse({ number: 1, event: "2015", state: "closed", summary: "Old news" });
        case "/ims/api/events/2015/incidents/5":
            return jsonResponse({ number: 5, event: "2015", state: "closed", summary: "Older bike" });
    }
    return incidentRoutes(url, init);
}

function goToModal(): HTMLDialogElement {
    return document.getElementById("goToModal") as HTMLDialogElement;
}

// The help modal's Ctrl+K hint, the Add Entry button's Ctrl+Enter, and the Go to... modal's Ctrl+Enter.
function modifierKeyTexts(): string[] {
    return [...document.querySelectorAll(".modifier-key")].map((el: Element): string => el.textContent ?? "");
}

function typeJumpNumber(value: string): HTMLInputElement {
    const input = document.getElementById("goto-number") as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return input;
}

function selectGoToEvent(event: string): HTMLSelectElement {
    const select = document.getElementById("goto-event") as HTMLSelectElement;
    select.value = event;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return select;
}

function selectGoToResource(resource: string): HTMLInputElement {
    const radio = document.getElementById(`goto-resource-${resource.replaceAll("_", "-")}`) as HTMLInputElement;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
    return radio;
}

test("Ctrl+K and Cmd+K open Go to... even while typing in a field", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);

    const entryBox = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    entryBox.focus();
    const ctrlK = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
    entryBox.dispatchEvent(ctrlK);
    expect(ctrlK.defaultPrevented).toBe(true);
    expect(goToModal().open).toBe(true);
    goToModal().close();

    entryBox.focus();
    const cmdK = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true });
    entryBox.dispatchEvent(cmdK);
    expect(cmdK.defaultPrevented).toBe(true);
    expect(goToModal().open).toBe(true);
    goToModal().close();

    // A bare k, or one with another modifier, is left alone.
    const bareK = new KeyboardEvent("keydown", { key: "k", bubbles: true, cancelable: true });
    entryBox.dispatchEvent(bareK);
    expect(bareK.defaultPrevented).toBe(false);
    const ctrlShiftK = new KeyboardEvent("keydown", { key: "K", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });
    entryBox.dispatchEvent(ctrlShiftK);
    expect(ctrlShiftK.defaultPrevented).toBe(false);
    expect(goToModal().open).toBe(false);
});

// Handing focus back on close is the browser's job, which happy-dom doesn't do,
// so the Playwright tests cover that.
test("Ctrl+K closes Go to... again", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const entryBox = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    entryBox.focus();

    entryBox.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(goToModal().open).toBe(true);
    expect(document.activeElement).toBe(document.getElementById("goto-number"));

    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(goToModal().open).toBe(false);
});

test("Go to... previews the typed Incident number, or says it doesn't exist", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const preview = document.getElementById("goto-preview")!;

    typeJumpNumber("5");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("#5 Lost bike (On Hold)");
    });
    expect(preview.classList.contains("text-danger")).toBe(false);

    typeJumpNumber("99");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("No IMS #99");
    });
    expect(preview.classList.contains("text-danger")).toBe(true);

    typeJumpNumber("abc");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("Enter an IMS number");
    });
});

test("Go to... previews a Field Report and a Visit", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const preview = document.getElementById("goto-preview")!;

    selectGoToResource("field_report");
    typeJumpNumber("5");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("FR #5 (Tool): A field report");
    });

    selectGoToResource("visit");
    typeJumpNumber("5");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("VS #5: Stardust");
    });

    typeJumpNumber("99");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("No VS #99");
    });
    expect(preview.classList.contains("text-danger")).toBe(true);
});

test("Go to... says so when the user can't access the typed record", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const preview = document.getElementById("goto-preview")!;

    selectGoToResource("field_report");
    typeJumpNumber("7");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("You don't have access to FR #7");
    });
    expect(preview.classList.contains("text-danger")).toBe(true);
});

test("Go to...'s Enter navigates, and Ctrl+Enter opens a new tab", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});
    const open = vi.spyOn(window, "open").mockImplementation((): null => null);

    const input = typeJumpNumber("5");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(assign).toHaveBeenCalledWith(`/ims/app/events/${eventName}/incidents/5`);
    });

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(open).toHaveBeenCalledWith(`/ims/app/events/${eventName}/incidents/5`, "_blank");
    });
});

test("Go to...'s Enter opens a Field Report or Visit at its own URL", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});

    selectGoToResource("field_report");
    const input = typeJumpNumber("5");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(assign).toHaveBeenCalledWith(`/ims/app/events/${eventName}/field_reports/5`);
    });

    selectGoToResource("visit");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(assign).toHaveBeenCalledWith(`/ims/app/events/${eventName}/visits/5`);
    });
});

test("Go to...'s Enter on a missing number stays put and says so", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});

    const input = typeJumpNumber("99");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(document.getElementById("goto-preview")!.textContent).toBe("No IMS #99");
    });
    expect(assign).not.toHaveBeenCalled();
});

test("Go to...'s Enter with no number goes to the list of that resource", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});
    await vi.waitFor((): void => {
        expect((document.getElementById("goto-event") as HTMLSelectElement).options.length).toBe(2);
    });
    const input = document.getElementById("goto-number") as HTMLInputElement;

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(assign).toHaveBeenLastCalledWith(`/ims/app/events/${eventName}/incidents`);

    selectGoToResource("field_report");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(assign).toHaveBeenLastCalledWith(`/ims/app/events/${eventName}/field_reports`);

    selectGoToResource("visit");
    selectGoToEvent("2015");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(assign).toHaveBeenLastCalledWith("/ims/app/events/2015/visits");
});

test("Go to...'s Enter on the current Incident just closes the modal", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(goToModal().open).toBe(true);

    const input = typeJumpNumber("1");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(goToModal().open).toBe(false);
    });
    expect(assign).not.toHaveBeenCalled();
});

test("Go to... defaults to the page's resource and relabels the input on change", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const input = document.getElementById("goto-number") as HTMLInputElement;

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    // This page is an Incident, so that resource is selected and named.
    expect((document.getElementById("goto-resource-incident") as HTMLInputElement).checked).toBe(true);
    expect(input.getAttribute("aria-label")).toBe("IMS#");

    selectGoToResource("field_report");
    expect(input.getAttribute("aria-label")).toBe("FR#");
    selectGoToResource("visit");
    expect(input.getAttribute("aria-label")).toBe("VS#");
});

test("Go to... offers every resource, even ones the user can't read here", async (): Promise<void> => {
    serverEventAccess.readIncidents = false;
    serverEventAccess.writeFieldReports = false;
    serverEventAccess.readVisits = false;
    await initIncidentPage(jumpRoutes);

    // Another event might allow them, so the modal doesn't check.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(goToModal().open).toBe(true);
    expect(document.getElementById("goto-resource-incident")!.classList.contains("d-none")).toBe(false);
    expect(document.getElementById("goto-resource-field-report")!.classList.contains("d-none")).toBe(false);
    expect(document.getElementById("goto-resource-visit")!.classList.contains("d-none")).toBe(false);
});

test("Go to... lists the events in reverse name order, and starts on the page's event", async (): Promise<void> => {
    serverEvents = [
        { id: 2, name: "2015", is_active: true },
        { id: eventId, name: eventName },
        { id: 3, name: "2020" },
    ];
    await initIncidentPage(jumpRoutes);
    const select = document.getElementById("goto-event") as HTMLSelectElement;
    await vi.waitFor((): void => {
        expect([...select.options].map((opt: HTMLOptionElement): string => opt.value)).toEqual(["2025", "2020", "2015"]);
    });

    // The page's event wins over the active one.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));
    expect(select.value).toBe(eventName);
});

test("Go to... previews and opens a record in another event", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});
    const preview = document.getElementById("goto-preview")!;
    await vi.waitFor((): void => {
        expect((document.getElementById("goto-event") as HTMLSelectElement).options.length).toBe(2);
    });

    const input = typeJumpNumber("5");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("#5 Lost bike (On Hold)");
    });
    selectGoToEvent("2015");
    await vi.waitFor((): void => {
        expect(preview.textContent).toBe("#5 Older bike (Closed)");
    });

    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(assign).toHaveBeenCalledWith("/ims/app/events/2015/incidents/5");
    });
});

test("Go to...'s Enter on this Incident's number in another event goes there", async (): Promise<void> => {
    await initIncidentPage(jumpRoutes);
    const assign = vi.spyOn(window.location, "assign").mockImplementation((): void => {});
    await vi.waitFor((): void => {
        expect((document.getElementById("goto-event") as HTMLSelectElement).options.length).toBe(2);
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true }));

    selectGoToEvent("2015");
    const input = typeJumpNumber("1");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await vi.waitFor((): void => {
        expect(assign).toHaveBeenCalledWith("/ims/app/events/2015/incidents/1");
    });
    expect(goToModal().open).toBe(true);
});

test("shortcut hints name Cmd on a Mac", async (): Promise<void> => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    await initIncidentPage(jumpRoutes);

    expect(modifierKeyTexts()).toEqual(["⌘", "⌘", "⌘"]);
});

test("shortcut hints name Ctrl off a Mac", async (): Promise<void> => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
    await initIncidentPage(jumpRoutes);

    expect(modifierKeyTexts()).toEqual(["Ctrl", "Ctrl", "Ctrl"]);
});

test("printing swaps in a filesystem-safe document title", async (): Promise<void> => {
    await initIncidentPage();

    window.dispatchEvent(new Event("beforeprint"));
    expect(document.title).toBe("IMS-2025-1_Dust-storm");
    window.dispatchEvent(new Event("afterprint"));
    expect(document.title).toBe("#1 Dust storm | 2025");
});

test("attachFile shows an uploading state, posts the file, then confirms and reverts", async (): Promise<void> => {
    await initIncidentPage();
    const attachUrl = `/ims/api/events/${eventName}/incidents/1/attachments`;
    const button = document.getElementById("attach_file") as HTMLInputElement;
    expect(button.value).toBe("Attach file");

    const labels: string[] = [];
    const uploads = mockXHR(
        (url) => url === attachUrl ? new Response(null, { status: 204 }) : undefined,
        { progress: [0.25, 1], onProgress: (): void => { labels.push(button.value); } },
    );

    vi.useFakeTimers();
    try {
        // The synchronous prefix of attachFile disables the button and relabels
        // it before the upload is awaited.
        const pending = page.attachFile();
        expect(button.disabled).toBe(true);
        expect(button.value).toBe("Uploading ...");

        await pending;

        // The file form data went to the attachments endpoint.
        expect(uploads.length).toBe(1);
        expect(uploads[0]!.url).toBe(attachUrl);
        expect(uploads[0]!.body).toBeInstanceOf(FormData);

        // The button tracked the upload, then waited on the server to store it.
        expect(labels).toEqual(["Uploading 25%", "Uploading 100%", "Uploading ..."]);

        // On success the button re-enables and briefly confirms.
        expect(button.disabled).toBe(false);
        expect(button.value).toBe("Uploaded ✓");

        // The confirmation reverts to the default label after a moment.
        vi.advanceTimersByTime(2000);
        expect(button.value).toBe("Attach file");
    } finally {
        vi.useRealTimers();
    }
});

test("attachFile sends the text in the entry box along with the file, then clears it", async (): Promise<void> => {
    await initIncidentPage();
    const textArea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    const submitButton = document.getElementById("report_entry_submit") as HTMLButtonElement;
    const locked: boolean[] = [];
    const uploads = mockXHR(
        (url) => url === `/ims/api/events/${eventName}/incidents/1/attachments` ? new Response(null, { status: 204 }) : undefined,
        { onProgress: (): void => { locked.push(textArea.readOnly, submitButton.disabled); } },
    );
    textArea.value = "The whiteboard at noon";
    textArea.dispatchEvent(new Event("input"));

    await page.attachFile();

    expect(uploads[0]!.body!.get("reportEntryText")).toBe("The whiteboard at noon");
    expect(locked).toEqual([true, true]);
    expect(textArea.value).toBe("");
    expect(textArea.readOnly).toBe(false);
    expect(submitButton.disabled).toBe(false);
    expect(submitButton.classList.contains("disabled")).toBe(true);
});

test("a failed attachment keeps the text in the entry box", async (): Promise<void> => {
    await initIncidentPage();
    mockXHR(() => undefined);
    const textArea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    const submitButton = document.getElementById("report_entry_submit") as HTMLButtonElement;
    textArea.value = "The whiteboard at noon";
    textArea.dispatchEvent(new Event("input"));

    await page.attachFile();

    expect(textArea.value).toBe("The whiteboard at noon");
    expect(textArea.readOnly).toBe(false);
    expect(submitButton.disabled).toBe(false);
    expect(submitButton.classList.contains("disabled")).toBe(false);

    // This page's beforeunload listener outlives the test, and looks for unsent text.
    textArea.value = "";
});

test("attachFile leaves blank text out of the upload", async (): Promise<void> => {
    await initIncidentPage();
    const uploads = mockXHR(() => new Response(null, { status: 204 }));
    const textArea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    textArea.value = " \n ";

    await page.attachFile();
    textArea.value = "";

    expect(uploads.length).toBe(1);
    expect(uploads[0]!.body!.has("reportEntryText")).toBe(false);
});

test("attachFile doesn't resend text that Add Entry is already sending", async (): Promise<void> => {
    await initIncidentPage();
    const uploads = mockXHR(() => new Response(null, { status: 204 }));
    const textArea = document.getElementById("report_entry_add") as HTMLTextAreaElement;
    textArea.value = "Sent by Add Entry";
    textArea.dispatchEvent(new Event("input"));

    document.getElementById("report_entry_submit")!.click();
    await page.attachFile();

    expect(uploads[0]!.body!.has("reportEntryText")).toBe(false);
    await vi.waitFor((): void => { expect(textArea.value).toBe(""); });
    expect(textArea.readOnly).toBe(false);
});

test("a failed attachment re-enables the button and surfaces the error", async (): Promise<void> => {
    await initIncidentPage();
    mockXHR(() => undefined);
    const button = document.getElementById("attach_file") as HTMLInputElement;

    await page.attachFile();

    // The button is left usable, keeps its default label (no success), and the
    // failure is shown to the user.
    expect(button.disabled).toBe(false);
    expect(button.value).toBe("Attach file");
    expect(document.getElementById("error_text")!.textContent).toContain("Failed to attach file");
});

test("only the attached field reports and visits are fetched in full", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const fullReads = requestsMatching(mock, /\/(field_reports|visits)\/\d+$/).map((r): string => r.url);
    expect(fullReads.toSorted()).toEqual([
        "/ims/api/events/2025/field_reports/7",
        "/ims/api/events/2025/visits/2",
    ]);
    // The unattached ones are in the attach dropdown all the same.
    const options = [...document.querySelectorAll("#attached_field_report_add option")]
        .map((o): string => (o as HTMLOptionElement).value);
    expect(options).toContain("FR#8");
    expect(options).toContain("VS#3");
});

test("a broadcast for an attached field report refetches it in full", async (): Promise<void> => {
    await initIncidentPage();

    serverFieldReports[0]!.report_entries!.push(
        { id: 22, created: "2025-08-25T10:20:00Z", author: "Tool", text: "a newer field note", system_entry: false },
    );
    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 7 });

    await vi.waitFor((): void => {
        expect(document.getElementById("report_entries")!.textContent).toContain("a newer field note");
    });
    channel.close();
});

test("a broadcast for an unattached field report doesn't fetch it in full", async (): Promise<void> => {
    const mock = await initIncidentPage();

    serverFieldReports[1]!.summary = "Unattached, renamed";
    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 8 });

    await vi.waitFor((): void => {
        const option = document.querySelector('#attached_field_report_add option[value="FR#8"]');
        expect(option?.textContent).toContain("Unattached, renamed");
    });
    expect(requestsMatching(mock, /\/field_reports\/8$/)).toEqual([]);
    channel.close();
});

function errorText(): string {
    return document.getElementById("error_text")!.textContent ?? "";
}

// Routes for a page opened on incidents/new, whose first edit creates #42.
function newIncidentRoutes(url: string, init?: RequestInit): Response | undefined {
    if (url.startsWith(`/ims/api/events/${eventName}/incidents/42/rangers/`)) {
        return new Response(null, { status: 204 });
    }
    if (url === `/ims/api/events/${eventName}/incidents/42/attachments`) {
        return new Response(null, { status: 200 });
    }
    return incidentRoutes(url, init);
}

// Routes for a page opened on incidents/new, where creating the incident fails.
function failedCreateRoutes(url: string, init?: RequestInit): Response | undefined {
    if (url === `/ims/api/events/${eventName}/incidents` && init?.body != null) {
        return problemResponse("can't create", 500);
    }
    return incidentRoutes(url, init);
}

test("an unauthenticated visitor is sent to the login page", async (): Promise<void> => {
    const replace = vi.spyOn(window.location, "replace").mockImplementation((): void => {});
    mockFetch((url, init) => {
        if (url === `/ims/api/auth?event_id=${eventName}`) {
            return jsonResponse({ authenticated: false });
        }
        if (url === url_logout) {
            return new Response(null, { status: 204 });
        }
        return incidentRoutes(url, init);
    });
    await import("../typescript/incident.ts");

    await vi.waitFor((): void => {
        expect(replace).toHaveBeenCalledWith(expect.stringContaining(url_login));
    });
});

test("an incident that fails to load shows the error, and the page stays read-only", async (): Promise<void> => {
    vi.spyOn(console, "error").mockImplementation((): void => {});
    vi.spyOn(console, "log").mockImplementation((): void => {});
    mockFetch((url, init) => url === `/ims/api/events/${eventName}/incidents/1` && init?.body == null
        ? problemResponse("no such incident", 404)
        : incidentRoutes(url, init));
    await import("../typescript/incident.ts");

    await vi.waitFor((): void => {
        expect(errorText()).toContain("Incident failed to load");
    });
    expect((document.getElementById("incident_summary") as HTMLInputElement).disabled).toBe(true);
});

test("a personnel load failure leaves the roster as bare handles", async (): Promise<void> => {
    serverIncident.rangers = [{ handle: "Tool" }, { role: "no handle" }, { handle: "Hot Slots" }];
    await initIncidentPage((url, init) => url === `/ims/api/personnel?event_id=${eventName}`
        ? problemResponse("directory down", 503)
        : incidentRoutes(url, init));

    const items = [...document.querySelectorAll<HTMLElement>("#incident_rangers_list li")];
    expect(items.map(li => li.dataset["rangerHandle"])).toEqual(["Hot Slots", "Tool"]);
    expect(items.map(li => li.querySelector("span")!.textContent)).toEqual(["Hot Slots", "Tool"]);
    expect(items[0]!.querySelector("a")).toBeNull();
});

test("failures to load the field reports, visits, and places are logged", async (): Promise<void> => {
    const consoleError = vi.spyOn(console, "error").mockImplementation((): void => {});
    await initIncidentPage((url, init) => {
        if (init?.body == null && (
            url === `/ims/api/events/${eventName}/field_reports` ||
            url === `/ims/api/events/${eventName}/visits` ||
            url === `/ims/api/events/${eventName}/places?exclude_external_data=true`)) {
            return problemResponse("database on fire", 500);
        }
        return incidentRoutes(url, init);
    });

    expect(consoleError).toHaveBeenCalledWith("Failed to load field reports: database on fire (HTTP 500)");
    expect(consoleError).toHaveBeenCalledWith("Failed to load visits: database on fire (HTTP 500)");
    expect(consoleError).toHaveBeenCalledWith("Failed to load places: database on fire (HTTP 500)");
    expect(document.querySelectorAll("#attached_field_reports li[data-fr-number], #attached_field_reports li[data-visit-number]").length).toBe(0);
});

test("an attached visit that fails to load is left off the list", async (): Promise<void> => {
    const consoleError = vi.spyOn(console, "error").mockImplementation((): void => {});
    await initIncidentPage((url, init) => url === `/ims/api/events/${eventName}/visits/2` && init?.body == null
        ? problemResponse("gone", 500)
        : incidentRoutes(url, init));

    expect(consoleError).toHaveBeenCalledWith("Failed to load attached visit 2: gone (HTTP 500)");
    expect(document.querySelector('#attached_field_reports li[data-visit-number="2"]')).toBeNull();
    expect(document.querySelector('#attached_field_reports li[data-fr-number="7"]')).not.toBeNull();
});

test("leaving with an unsent report entry asks the browser to confirm", async (): Promise<void> => {
    await initIncidentPage();

    const clean = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    (document.getElementById("report_entry_add") as HTMLTextAreaElement).value = "half a thought";
    const dirty = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
});

test("the n shortcut opens a new incident in another tab", async (): Promise<void> => {
    await initIncidentPage();
    const opened = { focus: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(opened as unknown as Window);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "n", bubbles: true }));

    expect(open).toHaveBeenCalledWith("./new", "_blank");
    expect(opened.focus).toHaveBeenCalled();
});

test("the incident type info link opens the type descriptions", async (): Promise<void> => {
    await initIncidentPage();

    const link = document.getElementById("show-incident-type-info")!;
    const click = new MouseEvent("click", { cancelable: true });
    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect((document.getElementById("incidentTypeInfoModal") as HTMLDialogElement).open).toBe(true);
    expect(document.getElementById("incident-type-info")!.textContent).toContain("A lost child");
});

test("linked incidents are sorted by event, then by number", async (): Promise<void> => {
    serverIncident.linked_incidents = [
        { event_id: eventId, event_name: eventName, number: 9 },
        { event_id: 2, event_name: "2015", number: 4 },
        { event_id: eventId, event_name: eventName, number: 3 },
    ];
    await initIncidentPage();

    const linked = [...document.querySelectorAll<HTMLElement>("#linked_incidents [data-incident-number]")]
        .map(li => `${li.dataset["eventName"]}#${li.dataset["incidentNumber"]}`);
    expect(linked).toEqual(["2015#4", "2025#3", "2025#9"]);
});

test("a location named like some other option on the page is saved as typed", async (): Promise<void> => {
    const mock = await initIncidentPage();
    const name = document.getElementById("incident_location_name") as HTMLInputElement;

    // An incident state.
    name.value = "closed";
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: "closed" }, number: 1 },
    ]);

    // A Ranger's handle.
    mock.mockClear();
    const handle = document.querySelector<HTMLOptionElement>("#ranger_handles option[value]")!.value;
    expect(handle).not.toBe("");
    name.value = handle;
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: handle }, number: 1 },
    ]);

    // An incident type.
    mock.mockClear();
    const typeName = document.querySelector<HTMLOptionElement>("#incident_types option[value]")!.value;
    expect(typeName).not.toBe("");
    name.value = typeName;
    await page.editLocationName();
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: typeName }, number: 1 },
    ]);
});

test("choosing a mutant vehicle place gives its name an MV suffix", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const option = document.querySelector<HTMLOptionElement>('option[data-type="MV"]')!;
    const name = document.getElementById("incident_location_name") as HTMLInputElement;
    name.value = option.value;
    await page.editLocationName();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
        { location: { name: "Disco Bus (MV)" }, number: 1 },
    ]);
});

test("a failed place choice marks the location name field", async (): Promise<void> => {
    await initIncidentPage((url, init) => url === "/ims/api/events/2025/incidents/1" && init?.body != null
        ? problemResponse("nope", 500)
        : incidentRoutes(url, init));

    const name = document.getElementById("incident_location_name") as HTMLInputElement;
    name.value = "Camp Friendly (5:00 & C)";
    await page.editLocationName();

    expect(name.classList.contains("is-invalid")).toBe(true);
    expect(errorText()).toContain("Failed to apply edit");
});

test("editing the location description posts it", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const description = document.getElementById("incident_location_description") as HTMLTextAreaElement;
    description.value = "near the porta-potties";
    change(description);

    await vi.waitFor((): void => {
        expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([
            { location: { description: "near the porta-potties" }, number: 1 },
        ]);
    });
});

test("re-picking the started time already stored sends nothing", async (): Promise<void> => {
    const mock = await initIncidentPage();

    const fp = MockFlatpickr.instances.find((f: MockFlatpickr): boolean => f.input.id === "started_datetime")!;
    // 03:00 in Los Angeles, the stored 10:00Z.
    fp.setDate(new Date(2025, 7, 25, 3, 0), true);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(postedBodies(mock, "/ims/api/events/2025/incidents/1")).toEqual([]);
});

//
// Rangers, types, and links: failures and stray controls
//

test("a failed Ranger addition marks the add field and re-enables it", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.startsWith("/ims/api/events/2025/incidents/1/rangers/") && init?.body != null
        ? problemResponse("nope", 500)
        : incidentRoutes(url, init));

    const rangerAdd = document.getElementById("ranger_add") as HTMLInputElement;
    rangerAdd.value = "Tulsa";
    await page.addRanger();

    expect(rangerAdd.classList.contains("is-invalid")).toBe(true);
    expect(rangerAdd.disabled).toBe(false);
    expect(rangerAdd.value).toBe("");
});

test("a failed role edit marks the role field", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.startsWith("/ims/api/events/2025/incidents/1/rangers/") && init?.body != null
        ? problemResponse("nope", 500)
        : incidentRoutes(url, init));

    const roleInput = document.querySelector<HTMLInputElement>('#incident_rangers_list li[data-ranger-handle="Tool"] input')!;
    roleInput.value = "medic";
    await page.setRangerRole(roleInput);

    expect(roleInput.classList.contains("is-invalid")).toBe(true);
});

test("Ranger, type, and link controls outside any row send nothing", async (): Promise<void> => {
    vi.spyOn(console, "log").mockImplementation((): void => {});
    const mock = await initIncidentPage();
    mock.mockClear();

    const wrapper = document.createElement("div");
    const button = document.createElement("button");
    wrapper.append(button);
    document.body.append(wrapper);
    await page.removeRanger(button);
    await page.removeIncidentType(button);
    await page.unlinkIncident(button);
    const input = document.createElement("input");
    wrapper.append(input);
    await page.setRangerRole(input);

    expect(mock.mock.calls).toEqual([]);
});

test("a failed Ranger removal shows the error and re-enables the button", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.includes("/rangers/") && init?.method === "DELETE"
        ? problemResponse("not allowed", 403)
        : incidentRoutes(url, init));

    const button = document.querySelector<HTMLButtonElement>('#incident_rangers_list li[data-ranger-handle="Tool"] button')!;
    await page.removeRanger(button);

    expect(errorText()).toContain("Failed to remove Ranger: not allowed (HTTP 403)");
    expect(button.disabled).toBe(false);
});

test("a failed type removal reloads the incident and shows the error", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.includes("/incident_types/") && init?.method === "DELETE"
        ? problemResponse("type is stuck", 500)
        : incidentRoutes(url, init));

    const junkLi = document.querySelector<HTMLLIElement>('#incident_types_list li[data-incident-type-id="1"]')!;
    await page.removeIncidentType(junkLi.querySelector("button")!);

    expect(errorText()).toContain("Failed to remove incident type: type is stuck (HTTP 500)");
    expect(document.querySelector('#incident_types_list li[data-incident-type-id="1"]')).not.toBeNull();
});

test("a failed type addition shows the error and marks the add field", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.includes("/incident_types/") && init?.body != null
        ? problemResponse("type refused", 500)
        : incidentRoutes(url, init));

    const typeAdd = document.getElementById("incident_type_add") as HTMLInputElement;
    typeAdd.value = "Lost Child";
    await page.addIncidentType();

    expect(errorText()).toContain("Failed to add incident type: type refused (HTTP 500)");
    expect(typeAdd.classList.contains("is-invalid")).toBe(true);
    expect(typeAdd.value).toBe("");
    expect(typeAdd.disabled).toBe(false);
});

test("a failed link shows the error and marks the link field", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.includes("/linked_incidents/") && init?.body != null
        ? problemResponse("link refused", 500)
        : incidentRoutes(url, init));

    const input = document.getElementById("linked_incident_add") as HTMLInputElement;
    input.value = "2015#2";
    await page.linkIncident(input);

    expect(errorText()).toContain("Failed to link incident: link refused (HTTP 500)");
    expect(input.classList.contains("is-invalid")).toBe(true);
    expect(input.value).toBe("");
});

test("a failed unlink shows the error and keeps the link", async (): Promise<void> => {
    await initIncidentPage((url, init) => url.includes("/linked_incidents/") && init?.method === "DELETE"
        ? problemResponse("unlink refused", 500)
        : incidentRoutes(url, init));

    const linkedLi = document.querySelector<HTMLElement>('#linked_incidents [data-incident-number="5"]')!;
    await page.unlinkIncident(linkedLi.querySelector("button")!);

    expect(errorText()).toContain("Failed to unlink incident: unlink refused (HTTP 500)");
    expect(document.querySelector('#linked_incidents [data-incident-number="5"]')).not.toBeNull();
});

test("a failed field report attachment shows the error and marks the dropdown", async (): Promise<void> => {
    vi.spyOn(console, "log").mockImplementation((): void => {});
    await initIncidentPage((url, init) => url.startsWith("/ims/api/events/2025/field_reports/8?action=attach")
        ? problemResponse("attach refused", 500)
        : incidentRoutes(url, init));

    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    select.value = "FR#8";
    await page.attachFieldReport();

    expect(errorText()).toContain("Failed to attach: attach refused (HTTP 500)");
    expect(select.classList.contains("is-invalid")).toBe(true);
});

test("a failed field report detachment shows the error", async (): Promise<void> => {
    vi.spyOn(console, "log").mockImplementation((): void => {});
    await initIncidentPage((url, init) => url.startsWith("/ims/api/events/2025/field_reports/7?action=detach")
        ? problemResponse("detach refused", 500)
        : incidentRoutes(url, init));

    const frLi = document.querySelector<HTMLLIElement>('#attached_field_reports li[data-fr-number="7"]')!;
    await page.detachFieldReport(frLi.querySelector("button")!);

    expect(errorText()).toContain("Failed to detach field report detach refused (HTTP 500)");
    expect(document.querySelector('#attached_field_reports li[data-fr-number="7"]')).not.toBeNull();
});

//
// A new incident: sub-resources create the incident first
//

test("adding a Ranger to a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);

    const rangerAdd = document.getElementById("ranger_add") as HTMLInputElement;
    rangerAdd.value = "Tulsa";
    await page.addRanger();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents")).toEqual([{ state: "new", priority: 3 }]);
    expect(postedBodies(mock, "/ims/api/events/2025/incidents/42/rangers/Tulsa")).toEqual([{ handle: "Tulsa" }]);
});

test("adding a type to a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);

    const typeAdd = document.getElementById("incident_type_add") as HTMLInputElement;
    typeAdd.value = "Lost Child";
    await page.addIncidentType();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents").length).toBe(1);
    expect(requestsMatching(mock, /\/incidents\/\d+\/incident_types\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/42/incident_types/2" },
    ]);
});

test("attaching a field report to a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);

    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    select.value = "FR#8";
    await page.attachFieldReport();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents").length).toBe(1);
    expect(mock.mock.calls.some(([url]) =>
        url === "/ims/api/events/2025/field_reports/8?action=attach&incident=42")).toBe(true);
});

test("linking from a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);

    const input = document.getElementById("linked_incident_add") as HTMLInputElement;
    input.value = "2015#2";
    await page.linkIncident(input);

    expect(postedBodies(mock, "/ims/api/events/2025/incidents").length).toBe(1);
    expect(requestsMatching(mock, /\/incidents\/\d+\/linked_incidents\//)).toEqual([
        { method: "POST", url: "/ims/api/events/2025/incidents/42/linked_incidents/2015/2" },
    ]);
});

test("attaching a file to a new incident creates it first", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(newIncidentRoutes);
    const uploads = mockXHR((url) =>
        url === "/ims/api/events/2025/incidents/42/attachments" ? new Response(null, { status: 204 }) : undefined);

    await page.attachFile();

    expect(postedBodies(mock, "/ims/api/events/2025/incidents").length).toBe(1);
    expect(uploads.map(u => u.url)).toEqual(["/ims/api/events/2025/incidents/42/attachments"]);
});

test("when a new incident can't be created, nothing is attached to it", async (): Promise<void> => {
    window.history.replaceState(null, "", "/ims/app/events/2025/incidents/new");
    const mock = await initIncidentPage(failedCreateRoutes);
    const uploads = mockXHR(() => new Response(null, { status: 204 }));

    const rangerAdd = document.getElementById("ranger_add") as HTMLInputElement;
    rangerAdd.value = "Tulsa";
    await page.addRanger();
    const typeAdd = document.getElementById("incident_type_add") as HTMLInputElement;
    typeAdd.value = "Lost Child";
    await page.addIncidentType();
    const select = document.getElementById("attached_field_report_add") as HTMLSelectElement;
    select.value = "FR#8";
    await page.attachFieldReport();
    const linkInput = document.getElementById("linked_incident_add") as HTMLInputElement;
    linkInput.value = "2015#2";
    await page.linkIncident(linkInput);
    await page.attachFile();

    expect(errorText()).toContain("Failed to apply edit: can't create (HTTP 500)");
    expect(typeAdd.classList.contains("is-invalid")).toBe(true);
    expect(mock.mock.calls.some(([url]) =>
        /\/(rangers|incident_types|linked_incidents)\/|action=attach/.test(url))).toBe(false);
    expect(uploads).toEqual([]);
});

//
// Attachments and broadcasts
//

test("a picked file is sent as the attachment, and a second upload cancels the first's revert", async (): Promise<void> => {
    await initIncidentPage();
    const uploads = mockXHR(() => new Response(null, { status: 204 }));
    const fileInput = document.getElementById("attach_file_input") as HTMLInputElement;
    const file = new File(["hello"], "hello.txt", { type: "text/plain" });
    Object.defineProperty(fileInput, "files", { configurable: true, value: [file] });
    const button = document.getElementById("attach_file") as HTMLInputElement;

    vi.useFakeTimers();
    try {
        await page.attachFile();
        expect(button.value).toBe("Uploaded ✓");
        vi.advanceTimersByTime(1500);
        await page.attachFile();
        // The first upload's revert would have fired by now, had it not been cancelled.
        vi.advanceTimersByTime(1000);
        expect(button.value).toBe("Uploaded ✓");
        vi.advanceTimersByTime(1000);
        expect(button.value).toBe("Attach file");
    } finally {
        vi.useRealTimers();
    }

    expect(uploads.length).toBe(2);
    expect(uploads[0]!.body!.getAll("imsAttachment")).toEqual([file]);
});

test("a broadcast for a new field report adds it to the top of the attach dropdown", async (): Promise<void> => {
    await initIncidentPage();
    serverFieldReports.push({ number: 10, incident: null, summary: "Brand new FR", report_entries: [] });

    const channel = new BroadcastChannel("field_report_update");
    channel.postMessage({ event_id: eventId, field_report_number: 10 });

    await vi.waitFor((): void => {
        expect(document.querySelector('#attached_field_report_add option[value="FR#10"]')).not.toBeNull();
    });
    const frOptions = [...document.querySelectorAll<HTMLOptionElement>("#attached_field_report_add option")]
        .map(o => o.value).filter(v => v.startsWith("FR#"));
    expect(frOptions[0]).toBe("FR#10");
    channel.close();
});

test("a broadcast for a new visit adds it to the top of the attach dropdown", async (): Promise<void> => {
    await initIncidentPage();
    serverVisits.push({ number: 4, incident: null, guest_preferred_name: "Newcomer", report_entries: [] });

    const channel = new BroadcastChannel("visit_update");
    channel.postMessage({ event_id: eventId, visit_number: 4 });

    await vi.waitFor((): void => {
        expect(document.querySelector('#attached_field_report_add option[value="VS#4"]')).not.toBeNull();
    });
    const visitOptions = [...document.querySelectorAll<HTMLOptionElement>("#attached_field_report_add option")]
        .map(o => o.value).filter(v => v.startsWith("VS#"));
    expect(visitOptions[0]).toBe("VS#4");
    channel.close();
});

test("Mark as Junk asks first, then marks the Incident as junk", async (): Promise<void> => {
    const mock = await initIncidentPage();
    const incidentUrl = `/ims/api/events/${eventName}/incidents/1`;
    const banner = document.getElementById("junk_banner")!;
    const recordMenu = document.getElementById("record_menu")!;
    const markButton = document.getElementById("junk_mark")!;
    expect(banner.classList.contains("hidden")).toBe(true);
    expect(recordMenu.classList.contains("hidden")).toBe(false);

    markButton.click();
    await answerDialog("cancel");
    expect(postedBodies(mock, incidentUrl).filter((b): boolean => (b as ims.Incident).junk != null)).toEqual([]);

    serverIncident.junk = true;
    markButton.click();
    await answerDialog("ok");
    await vi.waitFor((): void => {
        expect(banner.classList.contains("hidden")).toBe(false);
    });
    expect(postedBodies(mock, incidentUrl)).toContainEqual({ junk: true, number: 1 });
    expect(recordMenu.classList.contains("hidden")).toBe(true);
});

test("Not Junk on a junk Incident's banner unmarks it", async (): Promise<void> => {
    serverIncident.junk = true;
    const mock = await initIncidentPage();
    const banner = document.getElementById("junk_banner")!;
    expect(banner.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("record_menu")!.classList.contains("hidden")).toBe(true);

    serverIncident.junk = false;
    document.getElementById("junk_unmark")!.click();
    await vi.waitFor((): void => {
        expect(banner.classList.contains("hidden")).toBe(true);
    });
    expect(postedBodies(mock, `/ims/api/events/${eventName}/incidents/1`)).toContainEqual({ junk: false, number: 1 });
    expect(document.getElementById("record_menu")!.classList.contains("hidden")).toBe(false);
});

test("junk field reports and visits aren't offered for attaching, and attached ones are badged", async (): Promise<void> => {
    serverFieldReports[0]!.junk = true; // attached
    serverFieldReports[1]!.junk = true; // unattached
    serverVisits[1]!.junk = true; // unattached
    await initIncidentPage();

    const options = [...document.querySelectorAll("#attached_field_report_add option")]
        .map((o): string => (o as HTMLOptionElement).value);
    expect(options).not.toContain("FR#8");
    expect(options).not.toContain("VS#3");
    expect(options).toContain("FR#9");

    await vi.waitFor((): void => {
        const attached = document.querySelector('#attached_field_reports li[data-fr-number="7"]');
        expect(attached?.querySelector(".junk-badge")?.textContent).toBe("Junk");
    });
    const attachedVisit = document.querySelector('#attached_field_reports li[data-visit-number="2"]')!;
    expect(attachedVisit.querySelector(".junk-badge")).toBeNull();
});

test("closing a junk Incident without a type doesn't nag for one", async (): Promise<void> => {
    serverIncident.junk = true;
    serverIncident.incident_type_ids = [];
    const mock = await initIncidentPage();

    const state = document.getElementById("incident_state") as HTMLSelectElement;
    state.value = "closed";
    await page.editState();

    expect(document.querySelector("dialog.ims-dialog[open]")).toBeNull();
    expect(postedBodies(mock, `/ims/api/events/${eventName}/incidents/1`)).toContainEqual({ state: "closed", number: 1 });
});

// An incident attachment that's an image, a field report one that's text, and
// a visit one that's a PDF, which can't be printed inline.
function attachPrintableFilesToEverySource(): void {
    serverIncident.report_entries![1]!.attachment = { name: "incident.jpg", previewable: true, media_type: "image/jpeg" };
    serverFieldReports[0]!.report_entries![0]!.attachment = { name: "notes.txt", previewable: true, media_type: "text/plain" };
    serverVisits[0]!.report_entries![0]!.attachment = { name: "form.pdf", previewable: true, media_type: "application/pdf" };
}

const incidentAttachmentUrl = "/ims/api/events/2025/incidents/1/attachments/2";
const fieldReportAttachmentUrl = "/ims/api/events/2025/field_reports/7/attachments/21";

function routesWithTextAttachment(text: string) {
    return (url: string, init?: RequestInit): Response | undefined => {
        if (url === fieldReportAttachmentUrl) {
            return new Response(text, { headers: { "Content-Type": "text/plain" } });
        }
        return incidentRoutes(url, init);
    };
}

function checkPrintAttachments(checked: boolean): void {
    const checkbox = document.getElementById("print_attachments_checkbox") as HTMLInputElement;
    checkbox.checked = checked;
    change(checkbox);
}

function printFigures(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>("#print_attachments .print_attachment")];
}

function printListItems(): string[] {
    return [...document.querySelectorAll("#print_attachments li")]
        .map((li: Element): string => li.textContent ?? "");
}

test("the print attachments checkbox is hidden when there are no attachments", async (): Promise<void> => {
    await initIncidentPage();

    expect(document.getElementById("print_attachments_control")!.classList.contains("hidden")).toBe(true);
});

test("the print attachments checkbox starts off and fetches nothing", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    const mock = await initIncidentPage(routesWithTextAttachment("hello"));

    expect(document.getElementById("print_attachments_control")!.classList.contains("hidden")).toBe(false);
    expect((document.getElementById("print_attachments_checkbox") as HTMLInputElement).checked).toBe(false);
    expect(document.getElementById("print_attachments")!.children.length).toBe(0);
    expect(mock.mock.calls.some(([u]): boolean => u === fieldReportAttachmentUrl)).toBe(false);
});

test("printing attachments lists all of them and renders images and text", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    await initIncidentPage(routesWithTextAttachment("<b>not bold</b>\nsecond line"));

    checkPrintAttachments(true);

    const items = printListItems();
    expect(items.length).toBe(3);
    expect(items.find((t: string): boolean => t.startsWith("incident.jpg"))).not.toContain("not printed here");
    expect(items.find((t: string): boolean => t.startsWith("notes.txt"))).toContain("(via field report #7)");
    expect(items.find((t: string): boolean => t.startsWith("form.pdf"))).toContain("(via VS #2)");
    expect(items.find((t: string): boolean => t.startsWith("form.pdf"))).toContain("not printed here");

    const figures = printFigures();
    expect(figures.map((f: HTMLElement): string => f.dataset["url"]!))
        .toEqual([incidentAttachmentUrl, fieldReportAttachmentUrl]);
    expect(figures[0]!.querySelector("img")!.getAttribute("src")).toBe(incidentAttachmentUrl);

    // The text goes in as text, never parsed as HTML.
    const pre = figures[1]!.querySelector("pre")!;
    await vi.waitFor((): void => {
        expect(pre.textContent).toBe("<b>not bold</b>\nsecond line");
    });
    expect(pre.querySelector("b")).toBeNull();
});

test("unchecking print attachments empties the appendix", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    await initIncidentPage(routesWithTextAttachment("hello"));

    checkPrintAttachments(true);
    expect(printFigures().length).toBe(2);

    checkPrintAttachments(false);
    expect(document.getElementById("print_attachments")!.children.length).toBe(0);
});

test("a stricken entry's attachment prints only while history is shown", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    serverIncident.report_entries![1]!.stricken = true;
    await initIncidentPage(routesWithTextAttachment("hello"));

    checkPrintAttachments(true);
    expect(printListItems().some((t: string): boolean => t.startsWith("incident.jpg"))).toBe(false);

    const history = document.getElementById("history_checkbox") as HTMLInputElement;
    history.checked = true;
    change(history);
    expect(printListItems().some((t: string): boolean => t.startsWith("incident.jpg"))).toBe(true);
});

test("redrawing the appendix reuses attachments already loaded", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    const mock = await initIncidentPage(routesWithTextAttachment("hello"));

    checkPrintAttachments(true);
    const before = printFigures();

    const history = document.getElementById("history_checkbox") as HTMLInputElement;
    history.checked = true;
    change(history);

    const after = printFigures();
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(mock.mock.calls.filter(([u]): boolean => u === fieldReportAttachmentUrl).length).toBe(1);
});

test("a long text attachment is truncated for printing", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    await initIncidentPage(routesWithTextAttachment("x".repeat(100_000)));

    checkPrintAttachments(true);

    const figure = printFigures()[1]!;
    await vi.waitFor((): void => {
        expect(figure.querySelector("pre")!.textContent!.length).toBe(64 * 1024);
    });
    expect(figure.querySelector("p")!.textContent).toContain("Only the first 65,536 characters are printed");
});

test("an image that won't load prints a note instead", async (): Promise<void> => {
    attachPrintableFilesToEverySource();
    await initIncidentPage(routesWithTextAttachment("hello"));

    checkPrintAttachments(true);
    const figure = printFigures()[0]!;
    figure.querySelector("img")!.dispatchEvent(new Event("error"));

    expect(figure.querySelector("img")).toBeNull();
    expect(figure.querySelector("p")!.textContent).toContain("couldn't be loaded for printing");
});
