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

"use strict";

//
// Globals
//

export let pathIds: {
    eventName: string|null,
    eventId: number|null,
    incidentNumber: number|null,
    fieldReportNumber: number|null,
    visitNumber: number|null,
} = {
    eventName: null,
    eventId: null,
    incidentNumber: null,
    fieldReportNumber: null,
    visitNumber: null,
};

export let eventAccess: AuthInfoEventAccess|null = null;

const incidentsPreferredStateKey = "preferred_incidents_state";
const preferredTableRowsPerPageKey = "preferred_table_rows_per_page";
const visitsPreferredStatusKey = "preferred_visits_status";
const keyboardShortcutsKey = "keyboard_shortcuts_enabled";
// Owned by theme.ts, which is a classic script and can't be imported from here.
const themeKey = "theme";

// The Clubhouse server that goes with this deployment. The server sets it on the page's <header>.
export function clubhouseURL(): string {
    return document.querySelector<HTMLElement>("header[data-clubhouse-url]")?.dataset["clubhouseUrl"]
        ?? "https://ranger-clubhouse.burningman.org";
}

//
// HTML encoding
//

export const integerRegExp: RegExp = /^\d+$/;

function idsFromPath(): {
    eventName: string|null,
    eventId: number|null,
    incidentNumber:number|null,
    fieldReportNumber: number|null,
    visitNumber:number|null,
} {
    const splits = window.location.pathname.split("/");

    // e.g. given splits of [dog, cat, emu] and s = "cat",
    // this will return "emu"
    function tokenAfter(s: string): string|null {
        const index = splits.indexOf(s);
        if (index < 0) {
            return null;
        }
        if (index >= splits.length-1) {
            return null;
        }
        if (splits[index+1] === "") {
            return null;
        }
        return splits[index+1]??null;
    }
    return {
        eventName: tokenAfter("events"),
        eventId: null,
        incidentNumber: parseInt10(tokenAfter("incidents")),
        fieldReportNumber: parseInt10(tokenAfter("field_reports")),
        visitNumber: parseInt10(tokenAfter("visits")),
    };
}

//
// URL substitution
//
export function urlReplace(url: string): string {
    const event: string|null = pathIds.eventName;
    if (event) {
        url = url.replace("<event_id>", event);
    }
    return url;
}


//
// Arrays
//

// Build an array from a range.
export function range(start: number, end: number, step?: number|null): number[] {
    if (step == null) {
        step = 1;
    } else if (step === 0) {
        throw new RangeError("step = 0");
    }

    return Array(end - start)
        .join("a")
        .split("a")
        .map(function(_val: string, i: number) { return (i * step) + start;} )
        ;
}


export function compareReportEntries(a: ReportEntry, b: ReportEntry): number {
    if (a.created! < b.created!) { return -1; }
    if (a.created! > b.created!) { return  1; }

    if (a.system_entry && ! b.system_entry) { return -1; }
    if (! a.system_entry && b.system_entry) { return  1; }

    if (a.text! < b.text!) { return -1; }
    if (a.text! > b.text!) { return  1; }

    return 0;
}


//
// Request making
//

// Requests authenticate by the access token cookie, which the browser attaches
// on its own. The page's JavaScript never sees the token.
export async function fetchNoThrow<T>(url: string, init: RequestInit|null): Promise<FetchRes<T>> {
    if (init == null) {
        init = {};
    }
    init.headers = new Headers(init.headers);
    // This is kind of a lie. Not all fetches in IMS expect to get JSON.
    // Can/should this just be removed?
    init.headers.set("Accept", "application/json");
    if (init.body != null) {
        init.method = init.method || "POST";

        // A FormData would otherwise be JSONified into "{}" below, silently
        // sending an empty request instead of the file.
        if (init.body instanceof FormData) {
            throw new Error("fetchNoThrow can't send FormData; use uploadNoThrow");
        }
        // assume body is supposed to be json
        init.headers.set("Content-Type", "application/json");
        if (typeof init.body !== "string") {
            init.body = JSON.stringify(init.body);
        }
    }
    let response: Response;
    try {
        response = await fetch(url, init);
    } catch (err: unknown) {
        if (err instanceof TypeError) {
            // "Failed to fetch"
            return {resp: null, json: null, err: "Server may be down"};
        }
        if (err instanceof Error) {
            return {resp: null, json: null, err: err.message};
        }
        throw err;
    }
    let err: string|null = null;
    if (!response.ok) {
        err = `${response.statusText} (${response.status})`;
        if (response.headers.get("content-type") === "application/problem+json") {
            let problem: Problem = await response.json();
            err = `${problem.detail??""} (HTTP ${response.status})`;
        }
    }
    let json: T|null = null;
    if (response.headers.get("content-type") === "application/json") {
        json = await response.json();
    }
    return {resp: response, json: json, err: err};
}

// Upload FormData, reporting how much of the request body has gone out. This
// uses XMLHttpRequest rather than fetch, because only XHR reports the progress
// of a request. onProgress gets a label like "42%", or a byte count when the
// total size isn't known.
export async function uploadNoThrow(
    url: string, body: FormData, onProgress: (progress: string) => void,
): Promise<{err: string|null}> {
    return new Promise((resolve): void => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url);
        xhr.setRequestHeader("Accept", "application/json");
        // Don't set a Content-Type: XHR derives it, with the multipart
        // boundary, from the FormData body, just as fetch does.
        xhr.upload.onprogress = (e: ProgressEvent): void => {
            onProgress(e.lengthComputable
                ? `${Math.min(100, Math.floor(100 * e.loaded / e.total))}%`
                : `${(e.loaded / 1e6).toFixed(1)} MB`);
        };
        // The bytes are out, but the server still has to store the file, so
        // stop showing a percentage while that finishes.
        xhr.upload.onload = (): void => {
            onProgress("...");
        };
        xhr.onload = (): void => {
            resolve({err: xhr.status < 400 ? null : uploadError(xhr)});
        };
        xhr.onerror = (): void => {
            resolve({err: "Upload failed"});
        };
        xhr.send(body);
    });
}

function uploadError(xhr: XMLHttpRequest): string {
    if (xhr.getResponseHeader("content-type") === "application/problem+json") {
        try {
            const problem: Problem = JSON.parse(xhr.responseText);
            return `${problem.detail??""} (HTTP ${xhr.status})`;
        } catch {
            // Fall through to the bare status.
        }
    }
    return `${xhr.statusText} (${xhr.status})`;
}

//
// Generic string formatting
//

// Pad a string representing an integer to two digits.
export function padTwo(value: number|string|null|undefined): string {
    if (value == null) {
        return "?";
    }
    return value.toString().padStart(2, "0");
}


// Convert a minute (0-60) into a value used by IMS form inputs.
// That is: round to the nearest multiple of 5 and pad to two digits.
export function normalizeMinute(minute: number): string {
    minute = Math.round(minute / 5) * 5;
    while (minute > 60) {
        minute -= 60;
    }
    return padTwo(minute);
}


// Apparently some implementations of Number.parseInt don't reliably use base
// 10 by default (eg. when encountering leading zeroes).
//
// This takes something like a string, and returns an integer if it can be parsed
// as an integer, or null otherwise (unlike parseInt!).
export function parseInt10(stringInt: string|null|undefined): number|null {
    if (stringInt == null) {
        return null;
    }
    const int = Number.parseInt(stringInt, 10);
    if (isNaN(int)) {
        return null;
    }
    return int;
}


//
// Elements
//

// Create a <time> element from a date.
function timeElement(date: Date): HTMLTimeElement {
    const timeStampContainer = document.createElement("time");
    timeStampContainer.setAttribute("datetime", date.toISOString());
    timeStampContainer.textContent = reportEntryDate(date);
    timeStampContainer.title = longFormatDate(date);
    return timeStampContainer;
}

// Disable an element
function disable(elements: Iterable<Element>) {
    for (const e of elements) {
        e.setAttribute("disabled", "");
    }
}


// Enable an element
function enable(elements: Iterable<Element>) {
    for (const e of elements) {
        e.removeAttribute("disabled");
    }
}


// Disable editing for an element
export function disableEditing() {
    disable(document.querySelectorAll(".form-control"));
    disable(document.querySelectorAll(".form-control-lite"));
    // these forms don't actually exist
    // disable(document.querySelectorAll("#entries-form input,select,textarea,button"));
    // disable(document.querySelectorAll("#attach-file-form input,select,textarea,button"));
    enable(document.querySelectorAll("input[type=search]"));  // Don't disable search fields
    // The Go to... box is navigation, not editing, so it stays usable on
    // read-only pages like Places.
    enable(document.querySelectorAll("#goto-number"));
    document.documentElement.classList.add("no-edit");
}


// Enable editing for an element
export function enableEditing() {
    enable(document.querySelectorAll(".form-control"));
    enable(document.querySelectorAll(".form-control-lite"));
    // these forms don't actually exist
    // enable(document.querySelectorAll("#entries-form input,select,textarea,button"));
    // enable(document.querySelectorAll("#attach-file-form :input,select,textarea,button"));
    document.documentElement.classList.remove("no-edit");
}

export function hide(selector: string): void {
    document.querySelectorAll(selector).forEach((el) => {
        el.classList.add("hidden");
    })
}

export function unhide(selector: string): void {
    document.querySelectorAll(selector).forEach((el) => {
        el.classList.remove("hidden");
    })
}

// Add an error indication to a control.
//
// The is-invalid class is a red border, which is no use to a screen reader (or
// to anyone who can't distinguish the color), so also mark the control invalid
// in the accessibility tree. Callers pair this with setErrorMessage, which is
// what actually announces what went wrong.
export function controlHasError(element: HTMLElement, clearTimeout: number = 5000) {
    element.classList.remove("is-valid");
    element.classList.add("is-invalid");
    element.setAttribute("aria-invalid", "true");
    setTimeout((): void=>{
        controlClear(element);
    }, clearTimeout);
}


// Add a success indication to a control. The green border is likewise invisible
// to assistive tech, so say that the edit was saved.
export function controlHasSuccess(element: HTMLElement, clearTimeout: number = 1000) {
    element.classList.remove("is-invalid");
    element.removeAttribute("aria-invalid");
    element.classList.add("is-valid");
    announce("Saved");
    setTimeout((): void=>{
        controlClear(element);
    }, clearTimeout);
}


// Clear error/success indication from a control
function controlClear(element: HTMLElement) {
    element.classList.remove("is-invalid");
    element.classList.remove("is-valid");
    element.removeAttribute("aria-invalid");
}


//
// Initialize the page. This should be called by each page after loading the DOM.
//
export async function commonPageInit(): Promise<PageInitResult> {
    detectTouchDevice();
    setupHelpModal();
    initNavbarToggler();
    initPopoverMenus();
    trackUncommittedInput();
    let authInfo: AuthInfo|null = null;
    pathIds = idsFromPath();
    {
        const {json, resp, err} = await getAuthInfo();
        if (err != null || json == null) {
            console.log(`Failed to fetch auth info: ${err}, ${resp?.status}`);
            setErrorMessage(`Failed to fetch auth info: ${err}, ${resp?.status}`);
            return {
                authInfo: {authenticated: false},
                eventDatas: Promise.resolve(null),
            };
        }
        authInfo = json;
    }
    let eds: Promise<EventData[]|null> = Promise.resolve(null);
    if (authInfo.authenticated) {
        eventAccess = authInfo.event_access?.[pathIds.eventName!]??null;
        pathIds.eventId = eventAccess?.event_id??null;
        eds =fetchNoThrow<EventData[]>(url_events, null).then(
            result => {
                if (result.err != null || result.json == null) {
                    console.log(`Failed to fetch events: ${result.err}`);
                    return null;
                }
                renderNavEvents(result.json);
                return result.json;
            }
        );
        setupGoTo(eds);
    }
    renderCommonPageItems(authInfo);
    renderModifierKeys();
    return {authInfo: authInfo, eventDatas: eds};
}

export async function getAuthInfo(): Promise<FetchRes<AuthInfo>> {
    const url = url_auth + (pathIds.eventName ? `?event_id=${pathIds.eventName}` : "");
    return await fetchNoThrow<AuthInfo>(url, null);
}

// setupMapLink points the given Map link at the current event's map URL and
// unhides it. The link stays hidden if the event has no map URL configured.
export function setupMapLink(mapLink: HTMLAnchorElement, events: EventData[]|null): void {
    const currentEvent = (events??[]).find(e => e.name === pathIds.eventName);
    if (!currentEvent?.map_url) {
        return;
    }
    mapLink.href = currentEvent.map_url;
    mapLink.classList.remove("d-none");
}

export async function redirectToLogin(): Promise<void> {
    // This clears the access token cookie
    await fetch(url_logout);
    clearLocalStorage();
    console.log("Logged out. Redirecting to login page")
    window.location.replace(`${url_login}?o=${encodeURIComponent(window.location.pathname)}`);
}

function renderCommonPageItems(authInfo: AuthInfo): void {
    if (authInfo.authenticated) {
        unhide(".if-logged-in");
        hide(".if-not-logged-in");
        document.querySelectorAll(".logged-in-user").forEach(e => {
            e.textContent = authInfo.user;
        });
        if (authInfo.admin) {
            unhide(".if-admin");
        }
    }
    if (!authInfo.authenticated) {
        hide(".if-logged-in");
        unhide(".if-not-logged-in");
        hide(".if-admin");
    }

    // Set the active event in the navbar, show "Incidents" and "Field Report" buttons
    const event: string|null = pathIds.eventName;
    if (event != null) {
        const eventLabel = typedElement("nav-event-id", HTMLElement);
        eventLabel.textContent = event;
        eventLabel.classList.add("active-event");

        const activeEventIncidents = document.getElementById("active-event-incidents") as HTMLAnchorElement|null;
        if (activeEventIncidents != null) {
            activeEventIncidents.href = urlReplace(url_viewIncidents);
            activeEventIncidents.classList.remove("hidden");

            if (window.location.pathname.startsWith(urlReplace(url_viewIncidents))) {
                activeEventIncidents.classList.add("active");
            }
        }

        const activeEventFRs = document.getElementById("active-event-field-reports") as HTMLAnchorElement|null;
        if (activeEventFRs != null) {
            activeEventFRs.href = urlReplace(url_viewFieldReports);
            activeEventFRs.classList.remove("hidden");

            if (window.location.pathname.startsWith(urlReplace(url_viewFieldReports))) {
                activeEventFRs.classList.add("active");
            }
        }

        const activeEventVisits = document.getElementById("active-event-visits") as HTMLAnchorElement|null;
        if (activeEventVisits != null) {
            activeEventVisits.href = urlReplace(url_viewVisits);
            activeEventVisits.classList.remove("hidden");

            if (window.location.pathname.startsWith(urlReplace(url_viewVisits))) {
                activeEventVisits.classList.add("active");
            }
        }

        const activeEventPlaces = document.getElementById("active-event-places") as HTMLAnchorElement|null;
        if (activeEventPlaces != null) {
            activeEventPlaces.href = urlReplace(url_viewPlaces);
            activeEventPlaces.classList.remove("hidden");

            if (window.location.pathname.startsWith(urlReplace(url_viewPlaces))) {
                activeEventPlaces.classList.add("active");
            }
        }
    }
}

// Event names in the order the nav's Events menu lists them: reverse
// alphabetical, which for events named by year puts the latest first.
function sortedEventNames(eds: EventData[]): string[] {
    return eds.map((ed) => ed.name).sort((a, b) => b.localeCompare(a));
}

function renderNavEvents(eds: EventData[]): void {
    const eventIds = sortedEventNames(eds);
    const navEvents = typedElement("nav-events", HTMLUListElement);
    for (const id of eventIds) {
        const anchor = document.createElement("a");
        anchor.textContent = id;
        anchor.classList.add("dropdown-item");
        anchor.href = url_viewIncidents.replace("<event_id>", id);
        const li = document.createElement("li");
        li.append(anchor);
        navEvents.append(li);
    }
}


//
// Touch device detection
//

// Add .touch or .no-touch class to top-level element if the browser is or is
// not on a touch device, respectively.
export function detectTouchDevice(): void {
    if ("ontouchstart" in document.documentElement) {
        document.documentElement.classList.add("touch");
    } else {
        document.documentElement.classList.add("no-touch");
    }
}


//
// Controls
//

// Select an option element with a given value from a given select element.
export function selectOptionWithValue(select: HTMLSelectElement, value: string|null) {
    for (const opt of select.options) {
        opt.selected = (opt.value === value);
    }
}

// initNavbarToggler makes the hamburger button show and hide the navbar's
// contents on narrow screens. Bootstrap's navbar CSS does the rest: .show
// displays the contents, and wider screens display them regardless.
function initNavbarToggler(): void {
    const toggler = document.querySelector<HTMLButtonElement>(".navbar-toggler");
    const nav = document.getElementById("navbarSupportedContent");
    if (toggler == null || nav == null) {
        return;
    }
    toggler.addEventListener("click", (): void => {
        const shown = nav.classList.toggle("show");
        toggler.setAttribute("aria-expanded", shown.toString());
    });
}

// initPopoverMenus wires up the dropdown menus built on the Popover API: a
// <button popovertarget=...> that toggles a <ul popover class="dropdown-menu">.
// The browser already handles opening, Esc, and light dismiss. This anchors
// each menu to its button, closes it once an item is picked (unless the menu
// is marked data-menu-stay-open), and adds arrow-key movement between items.
function initPopoverMenus(): void {
    for (const toggle of document.querySelectorAll<HTMLButtonElement>("button[popovertarget]")) {
        const menu = document.getElementById(toggle.getAttribute("popovertarget")!);
        if (menu == null || !menu.classList.contains("dropdown-menu")) {
            continue;
        }
        // Name the anchor explicitly, since the implicit one that popovertarget
        // sets up doesn't apply when we call showPopover ourselves.
        const anchorName = `--menu-${menu.id}`;
        toggle.style.setProperty("anchor-name", anchorName);
        menu.style.setProperty("position-anchor", anchorName);

        // Includes the box that addMenuFilter adds.
        const focusables = (): HTMLElement[] =>
            [...menu.querySelectorAll<HTMLElement>(":scope > li:not(.d-none) > :is(.dropdown-item, input)")];

        toggle.addEventListener("keydown", (e: KeyboardEvent): void => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                if (!menu.matches(":popover-open")) {
                    menu.showPopover();
                }
                focusables()[0]?.focus();
            }
        });
        menu.addEventListener("keydown", (e: KeyboardEvent): void => {
            // The filter box handles its own arrow keys (see addMenuFilter).
            if (e.target instanceof HTMLInputElement || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) {
                return;
            }
            const items = focusables();
            const i = items.indexOf(document.activeElement as HTMLElement);
            const next = items[e.key === "ArrowDown" ? i + 1 : i - 1];
            if (i >= 0 && next != null) {
                e.preventDefault();
                next.focus();
            }
        });
        if (!menu.hasAttribute("data-menu-stay-open")) {
            menu.addEventListener("click", (e: MouseEvent): void => {
                if ((e.target as Element).closest(".dropdown-item")) {
                    menu.hidePopover();
                }
            });
        }
    }
}

// addMenuFilter puts a type-to-filter search box at the top of a popover
// dropdown menu (see initPopoverMenus), hiding the items whose text doesn't
// match. An <li> marked
// data-menu-filter-keep is never hidden. onFilter hears each new query, e.g.
// for relabeling a "select all" item while only some items are showing.
export function addMenuFilter(
    toggle: HTMLElement,
    menu: HTMLElement,
    options: {placeholder?: string, onFilter?: (query: string)=>void} = {},
): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "search";
    input.className = "form-control form-control-sm";
    input.placeholder = options.placeholder ?? "Filter...";
    input.setAttribute("aria-label", input.placeholder);
    input.autocomplete = "off";
    input.setAttribute("data-1p-ignore", "true");
    input.setAttribute("data-bwignore", "true");
    input.setAttribute("data-lpignore", "true");

    const li = document.createElement("li");
    li.className = "menu-filter";
    li.dataset["menuFilterKeep"] = "";
    li.append(input);
    menu.prepend(li);
    menu.classList.add("menu-filterable");

    const filterableItems = (): HTMLElement[] =>
        [...menu.querySelectorAll<HTMLElement>(":scope > li:not([data-menu-filter-keep]) > .dropdown-item")];
    const visibleItems = (): HTMLElement[] =>
        [...menu.querySelectorAll<HTMLElement>(":scope > li:not(.d-none) > .dropdown-item")];

    const applyFilter = (): void => {
        const query = input.value.trim().toLowerCase();
        for (const item of filterableItems()) {
            const matches = (item.textContent ?? "").toLowerCase().includes(query);
            item.parentElement!.classList.toggle("d-none", !matches);
        }
        options.onFilter?.(query);
    };

    input.addEventListener("input", applyFilter);
    input.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (e.key === "ArrowDown") {
            // Land on the first match rather than on an always-shown item
            // like "select all".
            const matches = filterableItems().filter(i => !i.parentElement!.classList.contains("d-none"));
            const first = input.value ? matches[0] : visibleItems()[0];
            if (first) {
                e.preventDefault();
                first.focus();
            }
        } else if (e.key === "Enter") {
            e.preventDefault();
            const matches = filterableItems().filter(i => !i.parentElement!.classList.contains("d-none"));
            if (matches.length === 1) {
                matches[0]!.click();
            }
        } else if (e.key === "Escape") {
            // A search box with text in it takes Esc for clearing itself, so
            // the popover wouldn't close. Close it in one press, as Bootstrap
            // did, which clears the filter anyway. Safari doesn't focus a
            // clicked button, so there'd be no focus for the popover to restore.
            e.preventDefault();
            menu.hidePopover();
            toggle.focus();
        }
    });
    const onShown = (): void => {
        // On a phone, focusing would pop up the keyboard over the menu.
        if (!document.documentElement.classList.contains("touch")) {
            input.focus();
        }
    };
    const onHidden = (): void => {
        if (input.value !== "") {
            input.value = "";
            applyFilter();
        }
    };
    menu.addEventListener("toggle", (e: Event): void => {
        if ((e as ToggleEvent).newState === "open") {
            onShown();
        } else {
            onHidden();
        }
    });
    return input;
}

// The control the user has typed into since focusing it, if any. Only the
// focused control can be receiving keystrokes, so one variable suffices.
// Maintained by trackUncommittedInput.
let uncommittedControl: EventTarget|null = null;

// trackUncommittedInput watches for user input so that redraws can avoid
// overwriting a field the user is in the middle of editing. Called once per
// page by commonPageInit.
function trackUncommittedInput(): void {
    document.addEventListener("input", (e: Event): void => {
        uncommittedControl = e.target;
    }, true);
    document.addEventListener("focusout", (e: Event): void => {
        if (e.target === uncommittedControl) {
            uncommittedControl = null;
        }
    }, true);
}

// hasUncommittedInput reports whether the user has typed into the given
// control since focusing it and hasn't left the control yet, i.e. the
// control may hold input that no "change" event has committed.
export function hasUncommittedInput(element: Element): boolean {
    return element === uncommittedControl && document.activeElement === element;
}

// Set a form control's value from server state, unless the control holds
// the user's in-progress input. Overwriting it would discard the typing and
// clear the browser's dirty flag, so the control's "change" event would
// never fire on blur and the user's edit would be silently lost. Such a
// control may briefly show a stale value; it gets reconciled on the next
// redraw after blur.
export function setInputValue(
    element: HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement,
    value: string,
): void {
    if (hasUncommittedInput(element)) {
        return;
    }
    element.value = value;
}

// Set a flatpickr's date from server state, unless its (alt)input holds the
// user's in-progress input, i.e. a partially typed date (see setInputValue).
// Returns whether the date was applied, so callers can keep dependent UI
// (e.g. title tooltips) consistent with what's displayed.
export function setFlatpickrDate(element: FlatpickrHTMLInputElement, date: string): boolean {
    const fp = element._flatpickr;
    if ((fp.altInput != null && hasUncommittedInput(fp.altInput)) ||
        (fp.input != null && hasUncommittedInput(fp.input))) {
        return false;
    }
    fp.setDate(toPickerDate(new Date(date)), false, fp.config.altFormat!);
    return true;
}


//
// Incident data
//


// Look up a state's name given its ID.
function stateNameFromID(stateID: IncidentState): string {
    switch (stateID) {
        case "new"       : return "New";
        case "on_hold"   : return "On Hold";
        case "dispatched": return "Dispatched";
        case "on_scene"  : return "On Scene";
        case "closed"    : return "Closed";
        case "null"      :
            console.warn(`Unknown incident state ID: ${stateID}`);
            return "Unknown";
        default:
            console.warn(`Unknown incident state ID: ${stateID satisfies never}`);
            return "Unknown";
    }
}


// Look up a state's sort key given its ID.
function stateSortKeyFromID(stateID: IncidentState): number|undefined {
    switch (stateID) {
        case "new"       : return 1;
        case "on_hold"   : return 2;
        case "dispatched": return 3;
        case "on_scene"  : return 4;
        case "closed"    : return 5;
        case "null"      :
            console.warn(`Unknown incident state ID: ${stateID}`);
            return undefined;
        default:
            console.warn(`Unknown incident state ID: ${stateID satisfies never}`);
            return undefined;
    }
}

// key is Ranger handle
export type PersonnelMap = Record<string, Personnel>;

export async function fetchPersonnel(): Promise<{personnel: PersonnelMap|null, err: string|null}> {
    const {json, err} = await fetchNoThrow<Personnel[]>(urlReplace(url_personnel + "?event_id=<event_id>"), null);
    if (err != null) {
        const message = `Failed to load personnel: ${err}`;
        console.error(message);
        setErrorMessage(message);
        return {personnel: null, err: message};
    }
    const personnel: PersonnelMap = {};
    for (const record of json!) {
        switch (record.status) {
            case "active":
            case "alpha":
            case "inactive":
            case "inactive extension":
            case "prospective":
                personnel[record.handle] = record;
                break
            case "auditor":
                // Don't add auditors to the personnel list.
                break;
            default:
                console.log(`unrecognized status: ${record.status satisfies never}`);
                break;
        }
    }
    return {personnel: personnel, err: null};
}


// Return the state ID for a given incident.
export function stateForIncident(incident: Incident): IncidentState {
    // Data from 2014+ should have incident.state set.
    if (incident.state !== undefined) {
        return incident.state || 'null';
    }

    console.warn("Unknown state for incident: " + incident);
    return 'null';
}


// Return a summary for a given incident. A list item's summary already has the
// server's fallback to the first report entry applied.
export function summarizeIncidentOrFR(ifr: Incident|FieldReport|IncidentListItem|FieldReportListItem): string {
    if (ifr.summary) {
        return ifr.summary;
    }
    if (!("report_entries" in ifr)) {
        return "";
    }

    // Get the first line of the first report entry.
    for (const reportEntry of ifr.report_entries??[]) {
        if (reportEntry.system_entry) {
            // Don't use a system-generated entry in the summary
            continue;
        }

        const lines = reportEntry.text!.split("\n");
        for (const line of lines) {
            if (line) {
                return line;
            }
        }
    }
    return "";
}


// Get author for incident
function incidentAuthor(incident: Incident): string {
    for (const entry of incident.report_entries??[]) {
        if (entry.author) {
            return entry.author;
        }
    }

    return "(none)";
}


// Get author for field report
function fieldReportAuthor(report: FieldReport|FieldReportListItem): string {
    if ("author" in report) {
        return report.author || "(none)";
    }
    return incidentAuthor(report);
}


// Render incident as a string
export function incidentAsString(incident: Incident): string {
    if (incident.number == null) {
        return `New Incident`;
    }
    return `#${incident.number} ${summarizeIncidentOrFR(incident)}`;
}


// Render field report as a string
export function fieldReportAsString(report: FieldReport|FieldReportListItem): string {
    if (report.number == null) {
        return `New Field Report`;
    }
    return `FR #${report.number} (${fieldReportAuthor(report)}): ${summarizeIncidentOrFR(report)}`;
}

export function visitAsString(s: Visit|VisitListItem): string {
    if (s.number == null) {
        return "New Visit";
    }
    return `VS #${s.number}: ${s.guest_preferred_name || s.guest_legal_name || ""}`;
}

// Return a short description for a given location.
function safeShortDescribeLocation(location: EventLocation): string {
    const locName: string = DataTable.render.text().display(location.name??"");
    let locAddr: string = DataTable.render.text().display(location.address);
    if (locAddr) {
        locAddr = `(${locAddr})`;
    }
    return [locName, locAddr].join(" ");
}

// Return a short description for a given location.
function shortDescribeLocation(location: EventLocation): HTMLSpanElement {
    const sp = document.createElement("span");
    sp.append(location.name??"");
    if (location.address) {
        sp.append(document.createElement("wbr"));
        sp.append(` (${location.address})`);
    }
    return sp;
}


//
// DataTables rendering
//

export type RenderValue = number|string|Node|null|undefined;

export function renderSortedSpan(strings: string[]): Node {
    const sortedCopy = strings.toSorted((a, b) => a.localeCompare(b));

    const sp = document.createElement("span");
    for (const [i, s] of sortedCopy.entries()) {
        if (i === sortedCopy.length - 1) {
            sp.append(s);
        } else {
            sp.append(s + ", ", document.createElement("wbr"));
        }
    }
    return sp;
}

export function renderIncidentNumber(incidentNumber: number|null, type: string, _incidentOrFROrVisit: any): RenderValue {
    switch (type) {
        case "display":
            if (incidentNumber == null) {
                return null;
            }
            const link = document.createElement("a");
            link.href = urlReplace(url_viewIncidentNumber).replace("<number>", incidentNumber.toString());
            link.text = incidentNumber.toString();
            return link;
        case "filter":
        case "type":
        case "sort":
        case undefined:
            return incidentNumber;
        default:
            return undefined
    }
}

export function renderFieldReportNumber(fieldReportNumber: number|null, type: string, _fieldReport: any): RenderValue {
    switch (type) {
        case "display":
            if (fieldReportNumber == null) {
                return null;
            }
            const link = document.createElement("a");
            link.href = urlReplace(url_viewFieldReportNumber).replace("<number>", fieldReportNumber.toString());
            link.text = fieldReportNumber.toString();
            return link;
        case "filter":
        case "type":
        case "sort":
        case undefined:
            return fieldReportNumber;
        default:
            return undefined;
    }
}

export function renderVisitNumber(visitNumber: number|null, type: string, _visit: any): RenderValue {
    switch (type) {
        case "display":
            if (visitNumber == null) {
                return null;
            }
            const link = document.createElement("a");
            link.href = `${urlReplace(url_viewVisits)}/${visitNumber.toString()}`;
            link.text = visitNumber.toString();
            return link;
        case "filter":
        case "sort":
        case "type":
        case undefined:
            return visitNumber;
        default:
            return undefined;
    }
}

//
// Time zone
//

// The server's default IMS_TIME_ZONE, for the moment before a page's markup
// exists, e.g. when a test imports a module before loading its fixture.
const fallbackTimeZone = "America/Los_Angeles";
let _timeZone: string|null = null;

// The IANA time zone in which IMS shows and takes every date and time, whatever
// zone the viewer's device is in. The server sets it in each page's <head>.
export function imsTimeZone(): string {
    if (_timeZone == null) {
        const tz = document.querySelector<HTMLMetaElement>("meta[name='ims-time-zone']")?.content;
        if (!tz) {
            return fallbackTimeZone;
        }
        _timeZone = tz;
    }
    return _timeZone;
}

const _formatters = new Map<string, Intl.DateTimeFormat>();

// Formatters are expensive to build and the tables format thousands of dates,
// so each one is built once per time zone.
function zonedFormatter(name: string, locale: string|undefined, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    const timeZone = imsTimeZone();
    const key = `${name} ${timeZone}`;
    let formatter = _formatters.get(key);
    if (formatter == null) {
        formatter = new Intl.DateTimeFormat(locale, {...options, timeZone: timeZone});
        _formatters.set(key, formatter);
    }
    return formatter;
}

export interface ZonedParts {
    year: number;
    // 1 through 12
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
    // e.g. "Sun"
    weekday: string;
}

// The wall-clock reading in IMS's time zone at the given instant.
export function zonedParts(date: Date|number): ZonedParts {
    const parts = zonedFormatter("parts", "en-US", {
        weekday: "short",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hourCycle: "h23",
    }).formatToParts(date);
    const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find(p => p.type === type)?.value ?? "";
    return {
        year: Number(part("year")),
        month: Number(part("month")),
        day: Number(part("day")),
        hour: Number(part("hour")),
        minute: Number(part("minute")),
        second: Number(part("second")),
        weekday: part("weekday"),
    };
}

// How far IMS's time zone is ahead of UTC at the given instant, in milliseconds.
function zoneOffsetMillis(millis: number): number {
    const p = zonedParts(millis);
    const wallClock = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return wallClock - Math.floor(millis / 1000) * 1000;
}

// The instant at which IMS's time zone reads the given wall-clock time. Out of
// range fields roll over, as with the Date constructor, so day 0 is the last day
// of the previous month. A time that a DST change repeats resolves to its first
// occurrence, and one that a DST change skips lands an hour off.
export function zonedDate(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): Date {
    const asUTC = Date.UTC(year, month - 1, day, hour, minute, second);
    // The offset at asUTC itself may be on the other side of a DST change from the
    // answer, so correct once with the offset at the first guess.
    const guess = asUTC - zoneOffsetMillis(asUTC);
    return new Date(asUTC - zoneOffsetMillis(guess));
}

// Midnight in IMS's time zone, the given number of days before today.
export function startOfDay(daysAgo: number): Date {
    const today = zonedParts(Date.now());
    return zonedDate(today.year, today.month, today.day - daysAgo);
}

// Parse a human-entered datetime in IMS's time zone. Returns null for empty
// input (the date is being cleared), or undefined if the input couldn't be
// parsed. It's lenient: an optional weekday prefix and "@" separator are
// ignored, so it round-trips formatDateShort's output, and the time is optional
// (defaulting to midnight), as are its seconds.
export function parseDateInput(input: string): Date|null|undefined {
    const trimmed = input.trim();
    if (trimmed === "") {
        return null;
    }
    const match = trimmed.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT@]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*$/);
    if (match == null) {
        return undefined;
    }
    const year = parseInt10(match[1]!)!;
    const month = parseInt10(match[2]!)!;
    const day = parseInt10(match[3]!)!;
    const hour = match[4] != null ? parseInt10(match[4])! : 0;
    const minute = match[5] != null ? parseInt10(match[5])! : 0;
    const second = match[6] != null ? parseInt10(match[6])! : 0;
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
        return undefined;
    }
    const date = zonedDate(year, month, day, hour, minute, second);
    if (Number.isNaN(date.getTime())) {
        return undefined;
    }
    return date;
}

// e.g. "Wed, 8/28"
export function shortDate(date: Date|number): string {
    return zonedFormatter("shortDate", undefined, {
        weekday: "short",
        month: "numeric",
        day: "2-digit",
    }).format(date);
}

// e.g. "19:21"
export function shortTime(date: Date|number): string {
    return zonedFormatter("shortTime", undefined, {
        hour: "numeric",
        hour12: false,
        minute: "numeric",
    }).format(date);
}

// Returns something like "Sun, 2026-01-18 at 14:26:31 PST"
export function longFormatDate(date: Date|number): string {
    const formatter = zonedFormatter("long", "en-US", {
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        timeZoneName: 'short',
        hour12: false
    });
    const parts = formatter.formatToParts(date);

    const partMap: Record<string, string> = Object.fromEntries(parts.map(part => [part.type, part.value]));

    return `${partMap['weekday']}, ${partMap['year']}-${partMap['month']}-${partMap['day']} at ${partMap['hour']}:${partMap['minute']}:${partMap['second']} ${partMap['timeZoneName']}`;
}

// returns something like PDT
export function tzShortName(d: Date): string|null {
    const parts = zonedFormatter("tzShortName", undefined, { timeZoneName: 'short' }).formatToParts(d);
    return (parts.find(p => p.type === 'timeZoneName')?.value)??null;
}

// dateISO gives the YYYY-MM-DD format of the provided date in IMS's time zone.
export function dateISO(d: Date|number): string {
    const p = zonedParts(d);
    return `${p.year.toString().padStart(4, "0")}-${padTwo(p.month)}-${padTwo(p.day)}`;
}

export function timeHHMM(d: Date|number): string {
    const p = zonedParts(d);
    return `${padTwo(p.hour)}:${padTwo(p.minute)}`;
}

// Format a date in IMS's time zone to the second, e.g. "2026-08-23 12:00:59",
// a format parseDateInput accepts.
export function nerdDateTime(d: Date|number): string {
    const p = zonedParts(d);
    return `${dateISO(d)} ${padTwo(p.hour)}:${padTwo(p.minute)}:${padTwo(p.second)}`;
}

const shortMonthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Format a date in IMS's time zone, e.g. "Sun, Aug 16 @ 21:38", with the year
// ("Sun, Aug 16, 2026 @ 21:38") only when it isn't the current one.
export function reportEntryDate(date: Date|number): string {
    const p = zonedParts(date);
    const year = p.year === zonedParts(Date.now()).year ? "" : `, ${p.year}`;
    return `${p.weekday}, ${shortMonthNames[p.month - 1]} ${p.day}${year} @ ${padTwo(p.hour)}:${padTwo(p.minute)}`;
}

// Format a date in IMS's time zone, e.g. "Sun 2026-08-23 @ 12:00".
export function formatDateShort(date: Date): string {
    return `${zonedParts(date).weekday} ${dateISO(date)} @ ${timeHHMM(date)}`;
}

export function renderDate(date: string|undefined, type: string, _incidentOrFROrVisit: any): RenderValue {
    if (date === undefined) {
        return undefined;
    }
    const d = Date.parse(date);
    const fullDate = longFormatDateWithDayName(d);
    switch (type) {
        case "display":
            const dateSpan = document.createElement("span");
            dateSpan.title = fullDate;
            // The <br> makes this two lines; keep "Mon, 6/08" from wrapping into a third.
            dateSpan.classList.add("text-nowrap");
            const name = dayName(d);
            const dayLine = name == null ? shortDate(d) : `${name} ${zonedParts(d).weekday}`;
            dateSpan.append(dayLine, document.createElement("br"), shortTime(d));
            return dateSpan;
        case "filter":
            return [dayName(d), shortDate(d), shortTime(d)].filter((s?: string): boolean => s != null).join(" ");
        case "type":
        case "sort":
        case undefined:
            return d;
        default:
            return undefined;
    }
}

export function renderState(state: IncidentState, type: string, incident: Incident): RenderValue {
    if (state == null) {
        state = stateForIncident(incident);
    }

    switch (type) {
        case "display":
        case "filter":
        case "type":
        case undefined:
            return stateNameFromID(state);
        case "sort":
            return stateSortKeyFromID(state);
        default:
            return undefined;
    }
}

export type RenderType = "filter"|"display"|"type"|"sort"|undefined;

export function renderLocation(data: EventLocation|null, type: RenderType, _incident: Incident): RenderValue {
    if (data == null) {
        return undefined;
    }
    switch (type) {
        case "display":
            return shortDescribeLocation(data);
        case "filter":
        case "sort":
        case "type":
        case undefined:
            return safeShortDescribeLocation(data)??"";
        default:
            return undefined;
    }
}

// Includes the Rangers on the Incident's attached Visits.
export function renderRangerHandles(data: IncidentRanger[]|null, type: RenderType, incident: IncidentListItem): RenderValue {
    if (data == null) {
        return undefined;
    }
    const handles = [...new Set(
        [...data, ...incident.visit_rangers??[]]
            .map(r=>r.handle)
            .filter((h): h is string => h != null),
    )];
    switch (type) {
        case "display":
            return renderSortedSpan(handles);
        case "filter":
        case "sort":
        case "type":
        case undefined:
            return handles.toSorted((a, b) => a.localeCompare(b)).join(", ");
        default:
            return undefined;
    }
}

//
// Populate report entry text
//

const urlPattern = /\bhttps?:\/\/[^\s<>"]+/gi;

// Trim characters that usually end the sentence around a URL rather than the
// URL itself, e.g. "(see https://example.com/a)." Closing brackets are kept
// when the URL has a matching opener, as in Wikipedia links.
function trimUrlEnd(url: string): string {
    const pairs: Record<string, string> = {")": "(", "]": "[", "}": "{"};
    for (;;) {
        const last = url.slice(-1);
        if (".,;:!?'\"".includes(last)) {
            url = url.slice(0, -1);
            continue;
        }
        const opener = pairs[last];
        if (opener != null && url.split(opener).length < url.split(last).length) {
            url = url.slice(0, -1);
            continue;
        }
        return url;
    }
}

// Split text into text nodes and links for any http(s) URLs in it. Everything
// is built as DOM nodes, never HTML, so user text can't inject markup.
export function linkify(text: string): (string|HTMLAnchorElement)[] {
    const nodes: (string|HTMLAnchorElement)[] = [];
    let last = 0;
    for (const match of text.matchAll(urlPattern)) {
        const raw = trimUrlEnd(match[0]);
        let url: URL;
        try {
            url = new URL(raw);
        } catch {
            continue;
        }
        if (url.protocol !== "http:" && url.protocol !== "https:") {
            continue;
        }
        if (match.index > last) {
            nodes.push(text.slice(last, match.index));
        }
        const link = document.createElement("a");
        link.href = url.href;
        link.textContent = raw;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        nodes.push(link);
        last = match.index + raw.length;
    }
    if (last < text.length) {
        nodes.push(text.slice(last));
    }
    return nodes;
}

// The URL of a report entry's attachment, as seen from the current page, or
// null when the entry has none.
function attachmentURL(entry: ReportEntry): string|null {
    if (!entry.attachment?.name || !(pathIds.incidentNumber || pathIds.fieldReportNumber || pathIds.visitNumber)) {
        return null;
    }
    if (pathIds.fieldReportNumber != null) {
        // FR attachment on FR page
        const frNum = (pathIds.fieldReportNumber??"wontHappen").toString();
        return urlReplace(url_fieldReportAttachmentNumber)
            .replace("<field_report_number>", frNum)
            .replace("<attachment_number>", entry.id!.toString());
    } else if (pathIds.visitNumber != null) {
        // Visit attachment on visit page
        return urlReplace(url_visitAttachmentNumber)
            .replace("<visit_number>", pathIds.visitNumber.toString())
            .replace("<attachment_number>", entry.id!.toString());
    } else if (pathIds.incidentNumber != null && entry.frNum == null && entry.visitNum == null) {
        // incident attachment on incident page
        return urlReplace(url_incidentAttachmentNumber)
            .replace("<incident_number>", pathIds.incidentNumber.toString())
            .replace("<attachment_number>", entry.id!.toString());
    } else if (pathIds.incidentNumber != null && entry.frNum != null) {
        // FR attachment on incident page
        return urlReplace(url_fieldReportAttachmentNumber)
            .replace("<field_report_number>", entry.frNum.toString())
            .replace("<attachment_number>", entry.id!.toString());
    } else if (pathIds.incidentNumber != null && entry.visitNum != null) {
        // Visit attachment on incident page
        return urlReplace(url_visitAttachmentNumber)
            .replace("<visit_number>", entry.visitNum.toString())
            .replace("<attachment_number>", entry.id!.toString());
    } else {
        throw new Error(`Unknown attachment source for entry: ${entry}`);
    }
}

function reportEntryElement(entry: ReportEntry): HTMLDivElement {
    // Build a container for the entry

    const entryContainer: HTMLDivElement = document.createElement("div");
    entryContainer.classList.add("report_entry");

    const strikable: boolean = !entry.system_entry;

    if (entry.system_entry) {
        entryContainer.classList.add("report_entry_system");
    } else if (entry.stricken) {
        entryContainer.classList.add("report_entry_stricken");
    } else {
        entryContainer.classList.add("report_entry_user");
    }

    if (entry.frNum || entry.visitNum) {
        entryContainer.classList.add("report_entry_merged");
    }

    // Add the timestamp and author, with a Strike/Unstrike button

    const metaDataContainer: HTMLParagraphElement = document.createElement("p");
    metaDataContainer.classList.add("report_entry_metadata");

    if (strikable) {
        const strikeContainer: HTMLButtonElement = document.createElement("button");
        const entryId = entry.id!;
        const entryStricken = entry.stricken!;
        if (pathIds.incidentNumber != null) {
            // we're on the incident page
            if (entry.frNum) {
                const entryMerged = entry.frNum;
                // this is an entry from a field report, as shown on the incident page
                strikeContainer.onclick = async (_e: MouseEvent): Promise<void> => {
                    await setStrikeFieldReportEntry(entryMerged, entryId, !entryStricken);
                }
            } else if (entry.visitNum) {
                const entryMerged = entry.visitNum;
                // this is an entry from a visit, as shown on the incident page
                strikeContainer.onclick = async (_e: MouseEvent): Promise<void> => {
                    await setStrikeVisitEntry(entryMerged, entryId, !entryStricken);
                }
            } else {
                const incidentNum = pathIds.incidentNumber;
                // this is an incident entry on the incident page
                strikeContainer.onclick = async (_e: MouseEvent): Promise<void> => {
                    await setStrikeIncidentEntry(incidentNum, entryId, !entryStricken);
                }
            }
        } else if (pathIds.fieldReportNumber != null) {
            // we're on the field report page
            const fieldReportNum = pathIds.fieldReportNumber;
            strikeContainer.onclick = async (_e: MouseEvent): Promise<void> => {
                await setStrikeFieldReportEntry(fieldReportNum, entryId, !entryStricken);
            }
        } else if (pathIds.visitNumber != null) {
            // we're on the visit page
            const visitNum = pathIds.visitNumber;
            strikeContainer.onclick = async (_e: MouseEvent): Promise<void> => {
                await setStrikeVisitEntry(visitNum, entryId, !entryStricken);
            }
        }
        strikeContainer.classList.add("badge", "btn", "btn-danger", "remove-badge", "float-end");
        strikeContainer.textContent = entry.stricken ? "Unstrike" : "Strike";

        metaDataContainer.append(strikeContainer);
    }

    const timeStampContainer = timeElement(new Date(entry.created!));
    timeStampContainer.classList.add("report_entry_timestamp");

    metaDataContainer.append(timeStampContainer, ", ");
    addDayName(timeStampContainer);

    const authorContainer: HTMLSpanElement = document.createElement("span");
    authorContainer.textContent = entry.author??"(unknown)";
    authorContainer.classList.add("report_entry_author");

    metaDataContainer.append(authorContainer);

    if (entry.frNum) {
        metaDataContainer.append(" ");

        const link: HTMLAnchorElement = document.createElement("a");
        link.textContent = "field report #" + entry.frNum;
        link.href = `${urlReplace(url_viewFieldReports)}/${entry.frNum}`;

        metaDataContainer.append("(via ", link, ")");
        metaDataContainer.classList.add("report_entry_source");
    } else if (entry.visitNum) {
        metaDataContainer.append(" ");

        const link: HTMLAnchorElement = document.createElement("a");
        link.textContent = "VS #" + entry.visitNum;
        link.href = `${urlReplace(url_viewVisits)}/${entry.visitNum}`;

        metaDataContainer.append("(via ", link, ")");
        metaDataContainer.classList.add("report_entry_source");
    }

    metaDataContainer.append(":");

    entryContainer.append(metaDataContainer);

    // Add report text
    const paragraphs: string[] = entry.text!.split(/\n\s*\n/);
    for (const paragraph of paragraphs) {
        const textContainer: HTMLParagraphElement = document.createElement("p");
        // Don't collapse whitespace; leave it how the user entered it.
        textContainer.style.whiteSpace = "pre-wrap";
        textContainer.classList.add("report_entry_text");
        textContainer.append(...linkify(paragraph));
        entryContainer.append(textContainer);
    }
    const url = attachmentURL(entry);
    if (url != null) {
        if (entry.attachment?.previewable) {
            const previewLink: HTMLAnchorElement = createSvgTextLink("#preview", "Preview");
            previewLink.href = url;
            previewLink.target = "_blank";
            entryContainer.append(previewLink);
        }
        const downloadLink: HTMLAnchorElement = createSvgTextLink("#download", "Download");
        downloadLink.href = `${url}?download=true`;
        entryContainer.append(downloadLink);
    }

    // Add a horizontal line after each entry

    const hr: HTMLHRElement = document.createElement("hr");
    hr.classList.add("m-1");
    entryContainer.append(hr);

    return entryContainer;
}

// Create a button-styled link that'll show an SVG icon and some text as its
// content. The svgID must reference an SVG that exists in the DOM already.
function createSvgTextLink(svgID: string, text: string): HTMLAnchorElement {
    const linkTemplate = typedElement("svg_link_template", HTMLTemplateElement);
    const linkFrag = linkTemplate.content.cloneNode(true) as DocumentFragment;
    linkFrag.querySelector("use")!.setAttributeNS(null, "href", svgID);
    linkFrag.querySelector("span")!.textContent = text;
    return linkFrag.querySelector("a")!;
}

// The current event's day names (e.g. "Man Burn"), keyed by "YYYY-MM-DD" in
// IMS's time zone.
let dayNames: Map<string, string> = new Map();
let dayNamesLoaded: Promise<void>|null = null;

// Fetches the event's day names, once per page load, however many callers ask.
export function loadDayNames(): Promise<void> {
    dayNamesLoaded ??= (async (): Promise<void> => {
        const {json, err} = await fetchNoThrow<EventDayName[]>(urlReplace(url_dayNames), null);
        if (err != null || json == null) {
            // The page is fine without them, so this isn't worth an error banner.
            console.warn(`Failed to load day names: ${err}`);
            return;
        }
        dayNames = new Map(json.map((dn: EventDayName): [string, string] => [dn.date, dn.name]));
    })();
    return dayNamesLoaded;
}

// The name of the day the date falls on, if it has one and loadDayNames has
// finished.
export function dayName(date: Date|number): string|undefined {
    return dayNames.get(dateISO(date));
}

// longFormatDate, preceded by the day's name if it has one.
export function longFormatDateWithDayName(date: Date|number): string {
    const name = dayName(date);
    return name == null ? longFormatDate(date) : `${name} ${longFormatDate(date)}`;
}

// Labels any report entries already drawn once the day names arrive, since
// this races the page's own loading.
async function labelReportEntryDays(): Promise<void> {
    await loadDayNames();
    for (const time of document.querySelectorAll<HTMLTimeElement>("#report_entries time.report_entry_timestamp")) {
        addDayName(time);
    }
}

// Puts the day's name, if it has one, in front of a report entry's timestamp.
function addDayName(time: HTMLTimeElement): void {
    if (time.previousElementSibling?.classList.contains("report_entry_day_name")) {
        return;
    }
    const date = new Date(time.dateTime);
    const name: string|undefined = dayName(date);
    if (name == null) {
        return;
    }
    const nameContainer: HTMLSpanElement = document.createElement("span");
    nameContainer.classList.add("report_entry_day_name");
    nameContainer.textContent = name;
    time.before(nameContainer, " ");
    time.title = longFormatDateWithDayName(date);
}

export function drawReportEntries(entries: ReportEntry[]): void {
    const container = typedElement("report_entries", HTMLElement);
    container.replaceChildren();

    for (const entry of entries) {
        container.append(reportEntryElement(entry));
    }

    drawnEntries = entries;
    drawPrintAttachments();
}

//
// Attachments appendix for printing
//

// The entries last drawn, from which the appendix is built.
let drawnEntries: ReportEntry[] = [];

// Image types that browsers can generally show in an <img>. TIFF only works in
// Safari, so elsewhere it falls back to a note when the image fails to load.
const printableImageTypes = ["image/gif", "image/jpeg", "image/png", "image/tiff", "image/webp"];
const printTextLimit = 64 * 1024;

// Builds the print-only appendix of attachments, when its checkbox is on. It's
// off on every page load, so attachments are only fetched for someone who
// means to print them.
function drawPrintAttachments(): void {
    const container = typedElement("print_attachments", HTMLElement);
    const withAttachment = drawnEntries.filter((e: ReportEntry): boolean => attachmentURL(e) != null);
    typedElement("print_attachments_control", HTMLElement).classList.toggle("hidden", withAttachment.length === 0);

    if (!typedElement("print_attachments_checkbox", HTMLInputElement).checked) {
        container.replaceChildren();
        return;
    }
    const showHistory = typedElement("history_checkbox", HTMLInputElement).checked;
    const entries = withAttachment.filter((e: ReportEntry): boolean => showHistory || !e.stricken);
    if (entries.length === 0) {
        container.replaceChildren();
        return;
    }

    // Attachments are served no-store, so reuse what's already been built rather
    // than fetching every attachment again on each redraw.
    const previous = new Map<string, HTMLElement>();
    for (const item of container.querySelectorAll<HTMLElement>(".print_attachment")) {
        previous.set(item.dataset["url"]!, item);
    }

    const heading = document.createElement("h2");
    heading.classList.add("h5");
    heading.textContent = "Attachments";
    const list = document.createElement("ul");
    const items: HTMLElement[] = [];
    for (const entry of entries) {
        const url = attachmentURL(entry)!;
        const kind = printKind(entry.attachment?.media_type);
        const li = document.createElement("li");
        li.textContent = printAttachmentCaption(entry);
        if (kind === "none") {
            li.append(" (not printed here; open it in IMS to print it)");
        } else {
            items.push(previous.get(url) ?? printAttachmentItem(entry, url, kind));
        }
        list.append(li);
    }
    container.replaceChildren(heading, list, ...items);
}

function printKind(mediaType: string|null|undefined): "image"|"text"|"none" {
    if (mediaType == null) {
        return "none";
    }
    if (printableImageTypes.includes(mediaType)) {
        return "image";
    }
    if (mediaType === "text/plain") {
        return "text";
    }
    return "none";
}

function printAttachmentCaption(entry: ReportEntry): string {
    let caption = `${entry.attachment!.name!}: ${longFormatDateWithDayName(new Date(entry.created!))}, ${entry.author??"(unknown)"}`;
    if (entry.frNum) {
        caption += ` (via field report #${entry.frNum})`;
    } else if (entry.visitNum) {
        caption += ` (via VS #${entry.visitNum})`;
    }
    return caption;
}

// Attachment content is untrusted, so it only ever goes into an <img> or into
// textContent, never anywhere it would be parsed as HTML.
function printAttachmentItem(entry: ReportEntry, url: string, kind: "image"|"text"): HTMLElement {
    const figure = document.createElement("figure");
    figure.classList.add("print_attachment");
    figure.dataset["url"] = url;
    const caption = document.createElement("figcaption");
    caption.textContent = printAttachmentCaption(entry);
    figure.append(caption);

    const failed = (): HTMLParagraphElement => {
        const p = document.createElement("p");
        p.textContent = "This attachment couldn't be loaded for printing. Open it in IMS to print it.";
        return p;
    };

    if (kind === "image") {
        const img = document.createElement("img");
        img.alt = entry.attachment!.name!;
        img.loading = "eager";
        img.addEventListener("error", (): void => img.replaceWith(failed()));
        img.src = url;
        figure.append(img);
    } else {
        const pre = document.createElement("pre");
        figure.append(pre);
        fetchTextPrefix(url, printTextLimit).then(({text, truncated}): void => {
            pre.textContent = text;
            if (truncated) {
                const note = document.createElement("p");
                note.textContent = `Only the first ${text.length.toLocaleString()} characters are printed. Open the attachment in IMS for the rest.`;
                figure.append(note);
            }
        }).catch((e: unknown): void => {
            console.error(e);
            pre.replaceWith(failed());
        });
    }
    return figure;
}

// Reads at most limit characters of a text attachment, without downloading the
// rest of a huge file.
async function fetchTextPrefix(url: string, limit: number): Promise<{text: string, truncated: boolean}> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to fetch ${url}: ${response.status}`);
    }
    if (response.body == null) {
        const text = await response.text();
        return {text: text.slice(0, limit), truncated: text.length > limit};
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
        const {done, value} = await reader.read();
        if (done) {
            text += decoder.decode();
            break;
        }
        text += decoder.decode(value, {stream: true});
        if (text.length > limit) {
            await reader.cancel();
            break;
        }
    }
    return {text: text.slice(0, limit), truncated: text.length > limit};
}

export function reportEntryEdited(): void {
    const text = typedElement("report_entry_add", HTMLTextAreaElement).value.trim();
    const submitButton = typedElement("report_entry_submit", HTMLButtonElement);

    submitButton.classList.remove("btn-default");
    submitButton.classList.remove("btn-warning");
    submitButton.classList.remove("btn-danger");

    if (!text) {
        submitButton.classList.add("disabled");
        submitButton.classList.add("btn-default");
    } else {
        submitButton.classList.remove("disabled");
        submitButton.classList.add("btn-warning");
    }
}

// The error callback for a report entry strike call.
// This function is designed to work from either the incident
// or the field report page.
function onStrikeError(err: string): void {
    const message = `Failed to set report entry strike status: ${err}`;
    console.log(message);
    setErrorMessage(message);
}

// This is the function to call when a report entry is successfully stricken.
// We need to be able to call either the incident.ts version or the field_report.ts
// version, depending on the current page in scope. The ims.ts TypeScript file should
// not depend on those files (lest there be a circular dependency), so we let those
// files register their functions here instead.
let strikeSuccessFunc: (() => Promise<void>)|null = null;
export function setOnStrikeSuccess(func: (() => Promise<void>)): void {
    strikeSuccessFunc = func;
}

async function setStrikeIncidentEntry(incidentNumber: number, reportEntryId: number, strike: boolean): Promise<void> {
    const url = urlReplace(url_incident_reportEntry)
        .replace("<incident_number>", incidentNumber.toString())
        .replace("<report_entry_id>", reportEntryId.toString());
    const {err} = await fetchNoThrow(url, {
        body: JSON.stringify({"stricken": strike}),
    });
    if (err != null) {
        onStrikeError(err);
    } else {
        await strikeSuccessFunc!();
    }
}

async function setStrikeFieldReportEntry(fieldReportNumber: number, reportEntryId: number, strike: boolean): Promise<void> {
    const url = urlReplace(url_fieldReport_reportEntry)
        .replace("<field_report_number>", fieldReportNumber.toString())
        .replace("<report_entry_id>", reportEntryId.toString());
    const {err} = await fetchNoThrow(url, {
        body: JSON.stringify({"stricken": strike}),
    });
    if (err != null) {
        onStrikeError(err);
    } else {
        await strikeSuccessFunc!();
    }
}

async function setStrikeVisitEntry(visitNumber: number, reportEntryId: number, strike: boolean): Promise<void> {
    const url = urlReplace(url_visit_reportEntry)
        .replace("<visit_number>", visitNumber.toString())
        .replace("<report_entry_id>", reportEntryId.toString());
    const {err} = await fetchNoThrow(url, {
        body: JSON.stringify({"stricken": strike}),
    });
    if (err != null) {
        onStrikeError(err);
    } else {
        await strikeSuccessFunc!();
    }
}

// This is the function to call when edits are being sent to the server.
// We need to be able to call either the incident.ts version or the field_report.ts
// version, depending on the current page in scope. The ims.ts TypeScript file should
// not depend on those files (lest there be a circular dependency), so we let those
// files register their functions here instead.
let sendEditsFunc: ((edits: Incident|FieldReport)=>Promise<{err:string|null}>)|null = null;
export function setSendEdits(func: ((edits: Incident|FieldReport)=>Promise<{err:string|null}>)): void {
    sendEditsFunc = func;
}

export async function submitReportEntry(): Promise<void> {
    const textArea = typedElement("report_entry_add", HTMLTextAreaElement);
    const submitButton = typedElement("report_entry_submit", HTMLButtonElement);
    const text = textArea.value;

    // Read-only means the text is already being sent.
    if (!text || textArea.readOnly) {
        return;
    }

    console.log("New report entry:\n" + text);

    // Disable the submit button to prevent repeat submissions
    submitButton.classList.add("disabled");
    textArea.readOnly = true;
    // send a dummy ID to appease the JSON parser in the server
    let err: string|null;
    try {
        ({err} = await sendEditsFunc!({"report_entries": [{"text": text, "id": -1}]}));
    } finally {
        textArea.readOnly = false;
    }
    if (err != null) {
        submitButton.classList.remove("disabled");
        submitButton.classList.remove("btn-default");
        submitButton.classList.remove("btn-warning");
        submitButton.classList.add("btn-danger");
        controlHasError(textArea);
        return;
    }
    // Clear the report entry
    textArea.value = "";
    // Reset the submit button and its "disabled" status
    reportEntryEdited();
}

// Uploads an attachment, taking along any text waiting in the report entry box
// so that it becomes part of the attachment's report entry. The box is locked
// meanwhile, and is only cleared if the upload succeeds.
export async function uploadWithReportEntryText(
    url: string, body: FormData, onProgress: (progress: string) => void,
): Promise<{err: string|null}> {
    const textArea = typedElement("report_entry_add", HTMLTextAreaElement);
    const submitButton = typedElement("report_entry_submit", HTMLButtonElement);

    // Read-only means the text is already being sent, by Add Entry or by
    // another upload, so it mustn't go out again with this file.
    if (!textArea.value.trim() || textArea.readOnly) {
        return uploadNoThrow(url, body, onProgress);
    }

    // this must match the key sought by the server
    body.append("reportEntryText", textArea.value);
    textArea.readOnly = true;
    submitButton.disabled = true;
    const {err} = await uploadNoThrow(url, body, onProgress);
    textArea.readOnly = false;
    submitButton.disabled = false;
    if (err == null) {
        textArea.value = "";
        reportEntryEdited();
    }
    return {err};
}

// Wires up the report entry controls that the Incident, Field Report, and
// Visit pages share.
export function initReportEntryControls(attachFile: ()=>Promise<void>): void {
    void labelReportEntryDays();
    typedElement("history_checkbox", HTMLInputElement).addEventListener("change", toggleShowHistory);
    typedElement("print_attachments_checkbox", HTMLInputElement).addEventListener("change", drawPrintAttachments);
    typedElement("report_entry_add", HTMLTextAreaElement).addEventListener("change", reportEntryEdited);
    typedElement("report_entry_submit", HTMLButtonElement).addEventListener("click", submitReportEntry);
    const fileInput = typedElement("attach_file_input", HTMLInputElement);
    fileInput.addEventListener("change", attachFile);
    typedElement("attach_file", HTMLInputElement).addEventListener("click", (): void => fileInput.click());
}

//
// Generated history display
//

export function toggleShowHistory(): void {
    const showHistory = typedElement("history_checkbox", HTMLInputElement).checked;
    typedElement("report_entries", HTMLElement).classList.toggle("hide-history", !showHistory);
    drawPrintAttachments();
}

export async function editFromElement(
    element: HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement,
    jsonKey: string,
    transform?: (v: string)=>string|number|null): Promise<void>
{
    let value: string|number|null = element.value;

    if (transform != null) {
        try {
            value = transform(value);
        } catch (e) {
            controlHasError(element);
            console.error(e);
            return;
        }
    }

    // Build a JSON object representing the requested edits

    const edits: EditMap = {};

    const keyPath: string[] = jsonKey.split(".");
    const lastKey: string = keyPath.pop()!;

    let current: EditMap = edits;
    for (const path of keyPath) {
        const next: EditMap = {};
        current[path] = next;
        current = next;
    }
    current[lastKey] = value??""

    // Send request to server

    const {err} = await sendEditsFunc!(edits);
    if (err != null) {
        controlHasError(element);
    } else {
        controlHasSuccess(element);
    }
}

//
// BroadcastChannel
//

export function newIncidentChannel(): BroadcastChannelTyped<IncidentBroadcast> {
    const incidentChannelName = "incident_update";
    return new BroadcastChannel(incidentChannelName);
}
export function newFieldReportChannel(): BroadcastChannelTyped<FieldReportBroadcast> {
    const fieldReportChannelName= "field_report_update";
    return new BroadcastChannel(fieldReportChannelName);
}
export function newVisitChannel(): BroadcastChannelTyped<VisitBroadcast> {
    const visitChannelName= "visit_update";
    return new BroadcastChannel(visitChannelName);
}

//
// EventSource
//

const reattemptMinTimeMillis = 10000;
const lastSseIDKey = "last_sse_id";

// Call this from each browsing context, so that it can queue up to become a leader
// to manage the EventSource.
export function requestEventSourceLock(): void  {
    // The "navigator.locks" API is only available over secure browsing contexts.
    // Secure contexts include HTTPS as well as non-HTTPS via localhost, so this is
    // really only when you try to connect directly to another host without TLS.
    // https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts
    if (!window.isSecureContext) {
        setErrorMessage("You're connected through an insecure browsing context. " +
            "Background SSE updates will not work!");
        return;
    }

    function tryAcquireLock(): Promise<void> {
        const {promise, resolve} = Promise.withResolvers<undefined>();
        subscribeToUpdates(resolve);
        return promise;
    }

    // Fire-and-forget this Promise to infinitely attempt to reconnect to the EventSource.
    // This addresses the following issue for when IMS lives on AWS, and ensures the
    // browsing context will always try to reestablish the EventSource connection.
    // https://github.com/burningmantech/ranger-ims-server/issues/1364
    void (async (): Promise<void> => {
        while (true) {
            const reattempt = new Promise(res => setTimeout(res, reattemptMinTimeMillis));
            // Acquire the lock, set up the EventSource, and start
            // broadcasting events to other browsing contexts.
            await navigator.locks.request("ims_eventsource_lock", tryAcquireLock);
            await reattempt;
        }
    })();
    return;
}

// This starts the EventSource call and configures event listeners to propagate
// updates to BroadcastChannels. The idea is that only one browsing context should
// have an EventSource connection at any given time.
//
// The "closed" param is a callback to notify the caller that the EventSource has
// been closed.
function subscribeToUpdates(closed: (_value?: undefined)=>void): void {
    const eventSource = new EventSource(
        url_eventSource, { withCredentials: true }
    );

    eventSource.addEventListener("open", function(): void {
        console.log("Event listener opened");
    });

    eventSource.addEventListener("error", function(): void {
        if (eventSource.readyState === EventSource.CLOSED) {
            console.log("Event listener closed");
            eventSource.close();
            closed();
        } else {
            // EventSource automatically reconnects in this case.
            console.log("Event listener error");
        }
    });

    eventSource.addEventListener("InitialEvent", function(e: MessageEvent<string>) {
        const previousId = localStorage.getItem(lastSseIDKey);
        console.log(`Got InitialEvent. Its lastEventId is ${e.lastEventId} and previousId is ${previousId}`);
        if (e.lastEventId === previousId) {
            return;
        }
        localStorage.setItem(lastSseIDKey, e.lastEventId);
        newIncidentChannel().postMessage({update_all: true});
        newFieldReportChannel().postMessage({update_all: true});
        newVisitChannel().postMessage({update_all: true});
    });

    eventSource.addEventListener("Incident", function(e: MessageEvent<string>) {
        localStorage.setItem(lastSseIDKey, e.lastEventId);
        newIncidentChannel().postMessage(JSON.parse(e.data) as IncidentBroadcast);
    });

    eventSource.addEventListener("FieldReport", function(e: MessageEvent<string>) {
        localStorage.setItem(lastSseIDKey, e.lastEventId);
        newFieldReportChannel().postMessage(JSON.parse(e.data) as FieldReportBroadcast);
    });

    eventSource.addEventListener("Visit", function(e: MessageEvent<string>) {
        localStorage.setItem(lastSseIDKey, e.lastEventId);
        newVisitChannel().postMessage(JSON.parse(e.data) as VisitBroadcast);
    });
}

// Set the user-visible error information on the page to the provided string.
//
// The banner is a role="alert" live region, but a live region that is
// display:none is not in the accessibility tree, so text written into it while
// it's still hidden is never announced. Unhide the banner *before* filling it
// in, so that a screen reader sees an alert appear with something in it.
export function setErrorMessage(msg: string): void {
    msg = `Error: ${msg}`;
    const errInfo: HTMLElement|null = document.getElementById("error_info");
    if (errInfo) {
        errInfo.classList.remove("hidden");
        errInfo.scrollIntoView();
    }
    const errText: HTMLElement|null = document.getElementById("error_text");
    if (errText) {
        errText.textContent = msg;
    }
}

// announce says something to assistive tech via the page's polite live region,
// for changes that are otherwise only visual. Callers should keep these terse
// and infrequent: a screen reader reads every one of them aloud.
export function announce(msg: string): void {
    const region: HTMLElement|null = document.getElementById("aria_live");
    if (!region) {
        return;
    }
    // Rewriting a live region with the text it already holds is not a mutation,
    // so a repeated message ("Saved", then "Saved" again) would be announced
    // only once. Clear it, then set the text in a later task so the two land as
    // separate mutations.
    region.textContent = "";
    setTimeout((): void => {
        region.textContent = msg;
    }, 0);
}

// ListSearch runs a list page's search box on the server. The event-wide list
// endpoints don't send report entries, so the table can't search them itself:
// instead the server answers a search with the matching records, and the table
// shows only the rows whose numbers are among them.
export type ListSearch = {
    // Whether the record with this number passes the current search. Every
    // record does when there's no search.
    matches: (number: number|null|undefined) => boolean;
    // Searches for q. Resolves to false, having changed nothing, when a later
    // search overtook this one, in which case there's nothing to redraw.
    search: (q: string) => Promise<boolean>;
    // Runs the current search again, e.g. because a record changed.
    refresh: () => Promise<boolean>;
};

// listURL is the list's URL template, e.g. url_incidents.
export function newListSearch(listURL: string): ListSearch {
    let query = "";
    let matching: Set<number>|null = null;
    let latest = 0;

    async function search(q: string): Promise<boolean> {
        const current = ++latest;
        query = q.trim();
        if (!query) {
            matching = null;
            return true;
        }
        const {json, err} = await fetchNoThrow<{number?: number|null}[]>(
            `${urlReplace(listURL)}?${new URLSearchParams({q: query}).toString()}`, null,
        );
        if (current !== latest) {
            return false;
        }
        if (err != null || json == null) {
            setErrorMessage(`Search failed: ${err}`);
            matching = new Set();
            return true;
        }
        matching = new Set(json.map(item => item.number).filter((n): n is number => n != null));
        return true;
    }

    return {
        matches: (number: number|null|undefined): boolean =>
            matching == null || (number != null && matching.has(number)),
        search: search,
        refresh: (): Promise<boolean> => search(query),
    };
}

// newUpdateAnnouncer returns a function to call on each live (SSE) update of a
// table. On a busy night these arrive in bursts, and a screen reader that reads
// out every single row change is unusable, so the burst is coalesced: nothing
// is said until the updates stop for debounceMs, and then only how many rows
// changed.
export function newUpdateAnnouncer(noun: string, debounceMs: number = 3000): () => void {
    let count = 0;
    let timer: ReturnType<typeof setTimeout>|undefined;
    return (): void => {
        count++;
        clearTimeout(timer);
        timer = setTimeout((): void => {
            announce(count === 1 ? `1 ${noun} updated` : `${count} ${noun}s updated`);
            count = 0;
        }, debounceMs);
    };
}

// newRemoteUpdateAnnouncer is the same idea for a detail page, which redraws
// itself whenever its record changes. Those changes include the user's own
// saves, which the server echoes back over SSE and which already announce
// "Saved" — so only an update that didn't follow a local edit is worth saying
// out loud. That's the one the user can't otherwise know about: someone else
// editing the record they're looking at.
export function newRemoteUpdateAnnouncer(msg: string, debounceMs: number = 3000): {
    noteLocalEdit: () => void;
    announceUpdate: () => void;
} {
    let lastLocalEdit = 0;
    let timer: ReturnType<typeof setTimeout>|undefined;
    return {
        noteLocalEdit: (): void => {
            lastLocalEdit = Date.now();
        },
        announceUpdate: (): void => {
            clearTimeout(timer);
            timer = setTimeout((): void => {
                // The echo of our own save lands ~debounceMs ago by the time
                // this fires; anything older than that came from elsewhere.
                if (Date.now() - lastLocalEdit < debounceMs + 1000) {
                    return;
                }
                announce(msg);
            }, debounceMs);
        },
    };
}

// newMutationChain returns a function that runs the mutations handed to it one
// at a time, in the order they were handed over.
//
// A detail page's mutations all share one chain, because each one refetches and
// redraws the record when it completes. Run concurrently, the redraws race, and
// whichever response lands last wins — which may be the older of the two, so the
// page settles on state the server has already moved past.
//
// A mutation that fails doesn't stall the ones queued behind it. onMutate, if
// given, is called as each mutation is enqueued; pass a
// newRemoteUpdateAnnouncer's noteLocalEdit, so the announcer can tell the
// user's own saves from someone else's edits.
export function newMutationChain(onMutate?: () => void): <T>(mutate: () => Promise<T>) => Promise<T> {
    let tail: Promise<unknown> = Promise.resolve();
    return <T>(mutate: () => Promise<T>): Promise<T> => {
        if (onMutate) {
            onMutate();
        }
        const result: Promise<T> = tail.then(mutate, mutate);
        tail = result.catch((): void => {});
        return result;
    };
}

export function clearErrorMessage(): void {
    const errText: HTMLElement|null = document.getElementById("error_text");
    if (errText) {
        errText.textContent = "";
    }
    const errInfo: HTMLElement|null = document.getElementById("error_info");
    if (errInfo) {
        errInfo.classList.add("hidden");
    }
}

// DataTables renders each column's sort control as a focusable element with
// role="button", but binds only a click handler, so a keyboard-only user can
// reach the control and still not sort any table (WCAG 2.1.1). Make those
// controls activatable with Enter and Space like the buttons they claim to be
// (and focusable, for the DataTables versions that don't do that part).
//
// Call this from the table's "init" handler, once the headers exist.
export function enableKeyboardSorting(tableId: string): void {
    const table: HTMLElement|null = document.getElementById(tableId);
    // Work on the DataTables container rather than the table itself: it only
    // exists once DataTables has wrapped the table, so it doubles as an "is
    // this initialized?" guard, and it sits above everything DataTables
    // rebuilds beneath it, which is what the delegated handler below needs.
    const container: HTMLElement|null|undefined = table?.closest(".dt-container");
    if (!container) {
        return;
    }

    function makeSortControlsFocusable(): void {
        for (const order of container!.querySelectorAll<HTMLElement>("thead .dt-column-order")) {
            if (order.tabIndex !== 0) {
                order.tabIndex = 0;
            }
        }
    }
    makeSortControlsFocusable();

    // DataTables rebuilds the header cells after init (when it works out the
    // column types) and again on redraws. A version that doesn't set the
    // tabindex itself loses it each time, so watch for that and put it back.
    // Only childList mutations are observed, so the tabIndex writes above
    // don't retrigger this.
    new MutationObserver(makeSortControlsFocusable).observe(container, {
        childList: true,
        subtree: true,
    });

    // Delegated, so it too survives the header being rebuilt.
    container.addEventListener("keydown", function (e: KeyboardEvent): void {
        const target: EventTarget|null = e.target;
        if (!(target instanceof HTMLElement) || !target.classList.contains("dt-column-order")) {
            return;
        }
        if (e.key !== "Enter" && e.key !== " ") {
            return;
        }
        // Space would otherwise scroll the page.
        e.preventDefault();
        target.click();
    });
}

// dialogModal drives a native <dialog class="ims-modal">, adding the Bootstrap
// modal behaviors that <dialog> lacks: a click on the backdrop closes it, as
// does a click on any [data-ims-close] element inside it.
export function dialogModal(dialog: HTMLDialogElement) {
    // A drag that starts inside the dialog and ends on the backdrop, e.g. a
    // text selection, clicks the dialog itself too, so only count a click
    // that was also pressed on the backdrop.
    let pressedOnBackdrop = false;
    dialog.addEventListener("pointerdown", (e: PointerEvent): void => {
        pressedOnBackdrop = e.target === dialog;
    });
    dialog.addEventListener("click", (e: MouseEvent): void => {
        if (pressedOnBackdrop && e.target === dialog) {
            dialog.close();
        }
        pressedOnBackdrop = false;
    });
    for (const el of dialog.querySelectorAll("[data-ims-close]")) {
        el.addEventListener("click", (): void => dialog.close());
    }
    return {
        show(): void {
            if (!dialog.open) {
                dialog.showModal();
            }
        },
        hide(): void {
            dialog.close();
        },
        toggle(): void {
            if (dialog.open) {
                dialog.close();
            } else {
                dialog.showModal();
            }
        },
    };
}

interface DialogOptions {
    message: string;
    okLabel?: string;
    // Whether to offer a Cancel button, i.e. whether this is a question.
    cancellable?: boolean;
    danger?: boolean;
    // If set, the dialog asks for a line of text, prefilled with this.
    inputValue?: string;
}

// showDialog is the in-page replacement for window.alert/confirm/prompt. It
// resolves with the input's value (or "" if there's no input) when the user
// clicks OK, or null if they back out.
function showDialog(opts: DialogOptions): Promise<string|null> {
    const dialog = document.createElement("dialog");
    dialog.className = "ims-dialog";

    const message = document.createElement("p");
    message.className = "ims-dialog-message";
    message.id = `ims-dialog-message-${Date.now()}`;
    message.textContent = opts.message;
    dialog.setAttribute("aria-labelledby", message.id);
    dialog.append(message);

    let input: HTMLInputElement|null = null;
    if (opts.inputValue != null) {
        input = document.createElement("input");
        input.type = "text";
        input.className = "form-control mb-3";
        input.value = opts.inputValue;
        input.setAttribute("aria-labelledby", message.id);
        dialog.append(input);
    }

    const buttons = document.createElement("div");
    buttons.className = "d-flex justify-content-end gap-2";
    if (opts.cancellable) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "btn btn-secondary ims-dialog-cancel";
        cancel.textContent = "Cancel";
        cancel.addEventListener("click", (): void => dialog.close());
        buttons.append(cancel);
    }
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = `btn ${opts.danger ? "btn-danger" : "btn-primary"} ims-dialog-ok`;
    ok.textContent = opts.okLabel ?? "OK";
    ok.addEventListener("click", (): void => dialog.close("ok"));
    buttons.append(ok);
    dialog.append(buttons);

    dialog.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (e.key === "Enter" && e.target === input) {
            e.preventDefault();
            dialog.close("ok");
        }
    });

    document.body.append(dialog);

    return new Promise((resolve): void => {
        dialog.addEventListener("close", (): void => {
            const confirmed = dialog.returnValue === "ok";
            const value = input?.value ?? "";
            dialog.remove();
            resolve(confirmed ? value : null);
        }, {once: true});
        dialog.showModal();
        if (input != null) {
            input.select();
        } else {
            ok.focus();
        }
    });
}

export function isDialogOpen(): boolean {
    return document.querySelector("dialog[open]") != null;
}

export async function alertDialog(message: string): Promise<void> {
    await showDialog({message: message});
}

export async function confirmDialog(
    message: string, opts?: {okLabel?: string; danger?: boolean},
): Promise<boolean> {
    return await showDialog({message: message, cancellable: true, ...opts}) != null;
}

export async function promptDialog(
    message: string, defaultValue: string, opts?: {okLabel?: string},
): Promise<string|null> {
    return await showDialog({message: message, cancellable: true, inputValue: defaultValue, ...opts});
}

export function windowFragmentParams(): URLSearchParams {
    const fragment = window.location.hash.startsWith("#")
        ? window.location.hash.substring(1)
        : window.location.hash;
    return new URLSearchParams(fragment);
}

export const incidentTableStates = ["all", "open", "active", "on_hold"] as const;
export type IncidentsTableState = typeof incidentTableStates[number];
export function isValidIncidentsTableState(value: string|null): value is IncidentsTableState {
    if (value) {
        return incidentTableStates.includes(value as IncidentsTableState);
    }
    return false;
}

export const visitsStatusValues = ["all", "current"] as const;
export type VisitsTableStatus = typeof visitsStatusValues[number];
export function isValidVisitsTableStatus(value: string|null): value is VisitsTableStatus {
    if (value) {
        return visitsStatusValues.includes(value as VisitsTableStatus);
    }
    return false;
}

export function setVisitsPreferredStatus(status: VisitsTableStatus|null): void {
    if (status) {
        localStorage.setItem(visitsPreferredStatusKey, status);
    } else {
        localStorage.removeItem(visitsPreferredStatusKey);
    }
}

export function getVisitsPreferredStatus(): VisitsTableStatus|null {
    const pref = localStorage.getItem(visitsPreferredStatusKey);
    if (isValidVisitsTableStatus(pref)) {
        return pref;
    }
    return null;
}

export function setIncidentsPreferredState(state: IncidentsTableState|null): void {
    if (state) {
        localStorage.setItem(incidentsPreferredStateKey, state);
    } else {
        localStorage.removeItem(incidentsPreferredStateKey);
    }
}

export function getIncidentsPreferredState(): IncidentsTableState|null {
    const pref = localStorage.getItem(incidentsPreferredStateKey);
    if (isValidIncidentsTableState(pref)) {
        return pref;
    }
    return null;
}

export const tableRowsPerPage = ["all", "25", "50", "100"] as const;
export type TableRowsPerPage = typeof tableRowsPerPage[number];
export function isValidTableRowsPerPage(value: string|null): value is TableRowsPerPage {
    if (value) {
        return tableRowsPerPage.includes(value as TableRowsPerPage);
    }
    return false;
}

export function setPreferredTableRowsPerPage(value: TableRowsPerPage|null): void {
    if (value) {
        localStorage.setItem(preferredTableRowsPerPageKey, value.toString());
    } else {
        localStorage.removeItem(preferredTableRowsPerPageKey);
    }
}

export function getPreferredTableRowsPerPage(): TableRowsPerPage|null {
    const pref: string|null = localStorage.getItem(preferredTableRowsPerPageKey);
    if (isValidTableRowsPerPage(pref)) {
        return pref;
    }
    return null;
}

export function coalesceRowsPerPage(...vals: (string|null)[]): TableRowsPerPage {
    for (const val of vals) {
        if (isValidTableRowsPerPage(val)) {
            return val;
        }
    }
    throw Error("No valid TableRowsPerPage value found");
}

export function clearLocalStorage(): void {
    localStorage.removeItem(incidentsPreferredStateKey);
    localStorage.removeItem(visitsPreferredStatusKey);
    localStorage.removeItem(preferredTableRowsPerPageKey);
    localStorage.removeItem(keyboardShortcutsKey);
    localStorage.removeItem(themeKey);
}

export function clearSessionStorage(): void {
    sessionStorage.clear();
}


//
// Load incident types
//

export async function loadIncidentTypes(): Promise<{types: IncidentType[], err: string|null}> {
    const {json, err} = await fetchNoThrow<IncidentType[]>(url_incidentTypes, null);
    if (err != null || json == null) {
        const message = `Failed to load incident types: ${err}`;
        console.error(message);
        setErrorMessage(message);
        return {
            types: [],
            err: message,
        };
    }
    json.sort((a: IncidentType, b: IncidentType): number => {
        return (a.name??"").localeCompare(b.name??"");
    });
    return {
        types: json,
        err: null,
    };
}

export function hideLoadingOverlay(): void {
    const overlay = document.getElementById("loading-overlay");
    if (overlay) {
        overlay.style.display = "none";
    }
}

// Input types that don't take typed characters, so shortcuts can fire while
// one is focused.
const nonTextInputTypes = new Set<string>([
    "button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit",
]);

// Returns whether single-key shortcuts should be ignored right now: because
// they're switched off, a dialog is open, or focus is in a field that takes
// typed characters (text inputs, textareas, selects, and contenteditables).
// Anything else, like a link or button, lets them through.
export function blockKeyboardShortcutFieldActive(): boolean {
    // IMS's shortcuts are single characters with no modifier, which speech-input
    // users trigger by accident just by talking. WCAG 2.1.4 therefore requires
    // that they be switchable; the Settings page offers the switch.
    if (!keyboardShortcutsEnabled()) {
        return true;
    }
    if (isDialogOpen()) {
        return true;
    }
    const active = document.activeElement;
    if (active instanceof HTMLInputElement) {
        return !nonTextInputTypes.has(active.type);
    }
    // A select jumps to the option matching a typed letter.
    if (active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) {
        return true;
    }
    return active instanceof HTMLElement && active.isContentEditable;
}

// The resources the Go to... modal can jump to. Each resource numbers its
// records independently, so the number alone is ambiguous and the modal has a
// resource selector to go with it.
type GoToResource = "incident"|"field_report"|"visit";

const goToResources: GoToResource[] = ["incident", "field_report", "visit"];

const goToResourceLabels: Record<GoToResource, string> = {
    incident: "IMS",
    field_report: "FR",
    visit: "VS",
};

// Every page has a #helpModal, which "?" toggles.
function setupHelpModal(): void {
    const modalEl = document.getElementById("helpModal");
    if (!(modalEl instanceof HTMLDialogElement)) {
        return;
    }
    const modal = dialogModal(modalEl);
    document.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (blockKeyboardShortcutFieldActive() || e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        if (e.key === "?") {
            modal.show();
        }
    });
    // Focus can linger on the Close button after the dialog closes, so keys
    // still land here while it's closed.
    modalEl.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (e.key === "?" && modalEl.open) {
            modal.hide();
            // Closing the dialog returns focus to the page, where the document's
            // "?" listener would otherwise reopen it straight away.
            e.stopPropagation();
        }
    });
}

// Ctrl/Cmd+K opens a modal for going to an Incident, Field Report, or Visit by
// event and number. Unlike the single-key shortcuts, it works while typing in a
// field, and it ignores the Settings switch, since WCAG 2.1.4 doesn't cover
// modified keys. It offers every resource in every event without checking
// what the user may read there; a lookup they can't make says so instead.
function setupGoTo(events: Promise<EventData[]|null>): void {
    const modalEl = document.getElementById("goToModal");
    if (!(modalEl instanceof HTMLDialogElement)) {
        return;
    }
    const eventSelect = typedElement("goto-event", HTMLSelectElement);
    const input = typedElement("goto-number", HTMLInputElement);
    const preview = typedElement("goto-preview", HTMLElement);
    const modal = dialogModal(modalEl);

    const resourceRadios: Record<GoToResource, HTMLInputElement> = {
        incident: typedElement("goto-resource-incident", HTMLInputElement),
        field_report: typedElement("goto-resource-field-report", HTMLInputElement),
        visit: typedElement("goto-resource-visit", HTMLInputElement),
    };

    // The event to start on when the page has none: the active one, else the
    // most recently created (highest ID). Names needn't sort chronologically.
    let fallbackEvent: string|null = null;
    let lookup: {key: string, result: Promise<Incident|FieldReport|Visit|string>}|null = null;
    let debounce: number|undefined;

    function defaultEvent(): string|null {
        return pathIds.eventName ?? fallbackEvent;
    }

    function setEventOptions(names: string[]): void {
        const selected = eventSelect.value;
        eventSelect.replaceChildren(...names.map((name: string): HTMLOptionElement => {
            const opt = document.createElement("option");
            opt.value = name;
            opt.textContent = name;
            return opt;
        }));
        eventSelect.value = names.includes(selected) ? selected : (defaultEvent() ?? "");
    }

    // The page's own event is there before the events list arrives, and even
    // if it never does.
    if (pathIds.eventName) {
        setEventOptions([pathIds.eventName]);
    }
    void events.then((eds: EventData[]|null): void => {
        if (eds == null) {
            return;
        }
        const names = sortedEventNames(eds);
        if (pathIds.eventName && !names.includes(pathIds.eventName)) {
            names.unshift(pathIds.eventName);
        }
        const latest = eds.reduce<EventData|null>(
            (max: EventData|null, ed: EventData): EventData|null => max == null || ed.id > max.id ? ed : max,
            null,
        );
        fallbackEvent = eds.find((ed: EventData): boolean => ed.is_active === true)?.name ?? latest?.name ?? null;
        setEventOptions(names);
    });

    function selectedEvent(): string|null {
        return eventSelect.value || null;
    }

    // The resource to select when the modal opens: the resource for the page you're on
    // (a record page or its list page), else Incident.
    function defaultResource(): GoToResource {
        const path = window.location.pathname;
        if (path.startsWith(urlReplace(url_viewFieldReports))) {
            return "field_report";
        }
        if (path.startsWith(urlReplace(url_viewVisits))) {
            return "visit";
        }
        return "incident";
    }

    function selectedResource(): GoToResource {
        return goToResources.find((resource: GoToResource): boolean => resourceRadios[resource].checked) ?? defaultResource();
    }

    // The number of the record the page is currently showing, for the given
    // event and resource.
    function currentNumber(event: string, resource: GoToResource): number|null {
        if (event !== pathIds.eventName) {
            return null;
        }
        switch (resource) {
            case "field_report":
                return pathIds.fieldReportNumber;
            case "visit":
                return pathIds.visitNumber;
            case "incident":
                return pathIds.incidentNumber;
        }
    }

    // The API URL that resolves an event, resource, and number to a record.
    function apiURL(event: string, resource: GoToResource, number: number): string {
        switch (resource) {
            case "field_report":
                return url_fieldReport.replace("<event_id>", encodeURIComponent(event)).replace("<field_report_number>", number.toString());
            case "visit":
                return url_visitNumber.replace("<event_id>", encodeURIComponent(event)).replace("<visit_number>", number.toString());
            case "incident":
                return url_incidentNumber.replace("<event_id>", encodeURIComponent(event)).replace("<incident_number>", number.toString());
        }
    }

    // The app URL for viewing an event, resource, and number.
    function viewURL(event: string, resource: GoToResource, number: number): string {
        switch (resource) {
            case "field_report":
                return url_viewFieldReportNumber.replace("<event_id>", encodeURIComponent(event)).replace("<number>", number.toString());
            case "visit":
                return url_viewVisitNumber.replace("<event_id>", encodeURIComponent(event)).replace("<number>", number.toString());
            case "incident":
                return url_viewIncidentNumber.replace("<event_id>", encodeURIComponent(event)).replace("<number>", number.toString());
        }
    }

    // The app URL for an event's list of a resource.
    function listURL(event: string, resource: GoToResource): string {
        switch (resource) {
            case "field_report":
                return url_viewFieldReports.replace("<event_id>", encodeURIComponent(event));
            case "visit":
                return url_viewVisits.replace("<event_id>", encodeURIComponent(event));
            case "incident":
                return url_viewIncidents.replace("<event_id>", encodeURIComponent(event));
        }
    }

    // A one-line description of a looked-up record.
    function describe(resource: GoToResource, record: Incident|FieldReport|Visit): string {
        switch (resource) {
            case "field_report":
                return fieldReportAsString(record as FieldReport);
            case "visit":
                return visitAsString(record as Visit);
            case "incident": {
                const incident = record as Incident;
                return `${incidentAsString(incident)} (${stateNameFromID(stateForIncident(incident))})`;
            }
        }
    }

    function enteredNumber(): number|null {
        const value = input.value.trim().replace(/^#/, "");
        return integerRegExp.test(value) ? parseInt10(value) : null;
    }

    function showPreview(text: string, isError: boolean): void {
        preview.textContent = text;
        preview.classList.toggle("text-danger", isError);
    }

    // Point the input at the given resource, adjusting its label.
    function updateResourceUI(resource: GoToResource): void {
        resourceRadios[resource].checked = true;
        input.setAttribute("aria-label", `${goToResourceLabels[resource]}#`);
    }

    // Resolves to the record, or to a message saying why there isn't one.
    function lookUp(event: string, resource: GoToResource, number: number): Promise<Incident|FieldReport|Visit|string> {
        const key = `${event}:${resource}:${number}`;
        if (lookup?.key !== key) {
            const result = fetchNoThrow<Incident|FieldReport|Visit>(apiURL(event, resource, number), null).then(({resp, json, err}) => {
                if (resp?.status === 404) {
                    return `No ${goToResourceLabels[resource]} #${number}`;
                }
                // E.g. someone who may only read their own Field Reports asking
                // for someone else's.
                if (resp?.status === 403) {
                    return `You don't have access to ${goToResourceLabels[resource]} #${number}`;
                }
                if (err != null || json == null) {
                    // Don't hold on to a failure that retrying might fix.
                    if (lookup?.result === result) {
                        lookup = null;
                    }
                    return `Couldn't look up ${goToResourceLabels[resource]} #${number}: ${err}`;
                }
                return json;
            });
            lookup = {key, result};
        }
        return lookup.result;
    }

    async function updatePreview(): Promise<void> {
        const event = selectedEvent();
        const resource = selectedResource();
        const number = enteredNumber();
        if (event == null) {
            showPreview("", false);
            return;
        }
        if (number == null) {
            const typed = input.value.trim() !== "";
            const label = goToResourceLabels[resource];
            const article = /^[AEIOU]/.test(label) ? "an" : "a";
            showPreview(typed ? `Enter ${article} ${label} number` : "", typed);
            return;
        }
        const result = await lookUp(event, resource, number);
        // A slow response for an earlier selection mustn't replace the current
        // one's preview.
        if (selectedEvent() !== event || selectedResource() !== resource || enteredNumber() !== number) {
            return;
        }
        if (typeof result === "string") {
            showPreview(result, true);
        } else {
            showPreview(describe(resource, result), false);
        }
    }

    async function go(newTab: boolean): Promise<void> {
        clearTimeout(debounce);
        const event = selectedEvent();
        const resource = selectedResource();
        const number = enteredNumber();
        // With no number, go to the list of that resource instead.
        if (event != null && input.value.trim() === "") {
            const url = listURL(event, resource);
            if (url === window.location.pathname && !newTab) {
                modal.hide();
                return;
            }
            navigate(url, newTab);
            return;
        }
        if (event == null || number == null) {
            await updatePreview();
            return;
        }
        if (number === currentNumber(event, resource) && !newTab) {
            modal.hide();
            return;
        }
        const result = await lookUp(event, resource, number);
        if (typeof result === "string") {
            showPreview(result, true);
            return;
        }
        navigate(viewURL(event, resource, number), newTab);
    }

    function navigate(url: string, newTab: boolean): void {
        if (newTab) {
            // A window.open() made while the browser is still handling a Cmd/Ctrl
            // keypress opens a background tab, as a Cmd-click would. Opening from
            // a fresh task, while the keypress still counts as user activation,
            // gets a foreground tab instead.
            setTimeout((): void => {
                window.open(url, "_blank")?.focus();
            });
            modal.hide();
            return;
        }
        // The modal stays up, so that it's still there if the user backs out of
        // the incident page's warning about unsent report text.
        window.location.assign(url);
    }

    function open(): void {
        const event = defaultEvent();
        // E.g. on a page with no event, before the events list has arrived.
        if (event == null) {
            return;
        }
        lookup = null;
        eventSelect.value = event;
        input.value = "";
        updateResourceUI(defaultResource());
        showPreview("", false);
        modal.show();
        input.focus();
    }

    eventSelect.addEventListener("change", (): void => {
        clearTimeout(debounce);
        void updatePreview();
    });
    for (const resource of goToResources) {
        resourceRadios[resource].addEventListener("change", (): void => {
            if (!resourceRadios[resource].checked) {
                return;
            }
            updateResourceUI(resource);
            clearTimeout(debounce);
            void updatePreview();
        });
    }
    input.addEventListener("input", () => {
        clearTimeout(debounce);
        debounce = window.setTimeout(updatePreview, 250);
    });
    input.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (e.key === "Enter") {
            e.preventDefault();
            void go(e.ctrlKey || e.metaKey);
        }
    });

    // Capture, so that no field's own key handling can swallow it first.
    document.addEventListener("keydown", (e: KeyboardEvent): void => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") {
            return;
        }
        e.preventDefault();
        if (e.repeat) {
            return;
        }
        if (modalEl.open) {
            modal.hide();
            return;
        }
        // Not over another dialog, which may be waiting on an answer.
        if (isDialogOpen()) {
            return;
        }
        open();
    }, {capture: true});
}

// Shortcut hints name the modifier key "Ctrl"; on Apple platforms, make it "⌘".
function renderModifierKeys(): void {
    if (!isApplePlatform()) {
        return;
    }
    for (const el of document.querySelectorAll(".modifier-key")) {
        el.textContent = "⌘";
    }
}

// Whether the platform's shortcut modifier is held: Cmd on Apple platforms, Ctrl elsewhere.
export function shortcutModifierHeld(e: KeyboardEvent): boolean {
    return isApplePlatform() ? e.metaKey : e.ctrlKey;
}

// Whether the browser runs on macOS or iOS, where shortcuts use Cmd rather than Ctrl.
// iPadOS reports itself as "MacIntel".
function isApplePlatform(): boolean {
    return /^(Mac|iPhone|iPad|iPod)/.test(navigator.platform);
}

// Single-key shortcuts are on unless the user has turned them off in Settings.
export function keyboardShortcutsEnabled(): boolean {
    return localStorage.getItem(keyboardShortcutsKey) !== "false";
}

export function setKeyboardShortcutsEnabled(enabled: boolean): void {
    if (enabled) {
        localStorage.removeItem(keyboardShortcutsKey);
    } else {
        localStorage.setItem(keyboardShortcutsKey, "false");
    }
}

// Remove the old LocalStorage caches that IMS no longer uses, so that
// they can't act against the ~5 MB per-domain limit of HTML5 LocalStorage.
// This can probably be removed after the 2025 event, when all the relevant
// computers have their caches purged.
function cleanupOldCaches(): void {
    localStorage.removeItem("lscache-ims.incident_types");
    localStorage.removeItem("lscache-ims.incident_types-cacheexpiration");
    localStorage.removeItem("lscache-ims.personnel");
    localStorage.removeItem("lscache-ims.personnel-cacheexpiration");
    localStorage.removeItem("ims.incident_types");
    localStorage.removeItem("ims.incident_types.deadline");
    localStorage.removeItem("ims.personnel");
    localStorage.removeItem("ims.personnel.deadline");
    localStorage.removeItem("incidents_preferred_state");
    // Tokens from before IMS moved them into a cookie.
    localStorage.removeItem("access_token");
    localStorage.removeItem("access_token_refresh_after");
}
cleanupOldCaches();

export function assertInstanceof<T>(
    value: unknown, type: {new (...args: any): T},
    message?: string): asserts value is T {
    if (value instanceof type) {
        return;
    }

    if (!message && value instanceof HTMLElement) {
        message = `DOM element with id '${value.id}' has type ${value.constructor.name}, but wanted ${type.name || typeof type}`;
    }

    throw new Error(
        message || `Value ${value} is not of type ${type.name || typeof type}`
    );
}


export function typedElement<T>(
    elementOrId: HTMLElement | string | null,
    type: {new (...args: any): T},
    message?: string): T
{
    if (typeof elementOrId === "string") {
        elementOrId = document.getElementById(elementOrId);
    }
    assertInstanceof(elementOrId, type, message);
    return elementOrId;
}

// Calls onPick with the data-value of whichever item in the menu is clicked.
export function onMenuPick(menu: HTMLElement, onPick: (value: string)=>void): void {
    menu.addEventListener("click", (e: MouseEvent): void => {
        const item = (e.target as Element).closest<HTMLElement>("[data-value]");
        if (item != null && menu.contains(item)) {
            onPick(item.dataset["value"]!);
        }
    });
}

//
// Junk
//

// Incidents, Field Reports, and Visits can be marked as junk, which hides them
// from the list pages. The link in the table's info line switches the table to
// show only the junk instead (see initJunkFilter).

// Prefixed to a junk row's summary in the list tables.
export function junkBadge(): HTMLSpanElement {
    const badge = document.createElement("span");
    badge.className = "badge text-bg-danger me-1 junk-badge";
    badge.textContent = "Junk";
    return badge;
}

// initJunkFilter hides the table's junk rows, and notes them in the table's
// info line ("Showing 1 to 25 of ..."), with a link that switches the table to
// showing only its junk rows (and the JunkOnlyNotice), and back.
export function initJunkFilter(
    table: DataTablesTable, onChange: ()=>void,
): {junkOnly: ()=>boolean} {
    let junkOnly = windowFragmentParams().get("junk") === "only";
    const isJunk = (rowIndex: number): boolean =>
        (table.data()[rowIndex] as {junk?: boolean|null}).junk === true;

    const notice = typedElement("junk_only_notice", HTMLElement);
    const setJunkOnly = (only: boolean): void => {
        junkOnly = only;
        notice.classList.toggle("hidden", !junkOnly);
    };
    setJunkOnly(junkOnly);
    const toggle = (): void => {
        setJunkOnly(!junkOnly);
        onChange();
        table.draw();
    };
    typedElement("junk_only_exit", HTMLButtonElement).addEventListener("click", toggle);

    table.search.fixed("junk", function (_searchStr: string, _rowData: object, rowIndex: number): boolean {
        return isJunk(rowIndex) === junkOnly;
    });

    table.on("info", function (_e: object, _settings: object, info: HTMLElement): void {
        const rows = table.data() as unknown as ArrayLike<object>;
        let total = 0;
        for (let i = 0; i < rows.length; i++) {
            if (isJunk(i)) {
                total++;
            }
        }
        // Without junk there's nothing to switch to, but once showing only
        // junk, there must always be a way back.
        if (total === 0 && !junkOnly) {
            return;
        }
        // Fold the note into DataTables' "(filtered from N total entries)",
        // or start a parenthetical if there isn't one.
        let text = info.textContent ?? "";
        let opening = " (";
        if (text.endsWith(")")) {
            text = text.slice(0, -1);
            opening = ", ";
        }
        info.textContent = junkOnly
            ? `${text}${opening}only junk`
            : `${text}${opening}including ${total} junk`;
        const control = document.createElement("span");
        control.className = "no-print";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-link btn-sm p-0 align-baseline junk-info-toggle";
        button.textContent = junkOnly ? "show non-junk" : "show only junk";
        button.addEventListener("click", toggle);
        control.append(" · ", button);
        info.append(control, ")");
    });
    return {junkOnly: (): boolean => junkOnly};
}

// initJunkControls wires up a record page's junk controls (the JunkTitle and
// JunkBanner templ components), which set the record's junk flag via sendEdits.
export function initJunkControls(
    noun: string, sendEdits: (edits: {junk?: boolean|null})=>Promise<{err: string|null}>,
): void {
    typedElement("junk_mark", HTMLButtonElement).addEventListener("click", async (): Promise<void> => {
        // The dialog returns focus to where it was, and this item is about to be
        // hidden along with its menu.
        typedElement("record_menu_toggle", HTMLButtonElement).focus();
        const confirmed = await confirmDialog(
            `Mark this ${noun} as junk? It won't be deleted, but it will be hidden from lists and search ` +
            `until it's marked as not junk again.`,
            {okLabel: "Mark as Junk", danger: true},
        );
        if (confirmed) {
            await sendEdits({junk: true});
        }
    });
    typedElement("junk_unmark", HTMLButtonElement).addEventListener("click", async (): Promise<void> => {
        await sendEdits({junk: false});
    });
}

// drawJunk shows whether a record is junk. A record that hasn't been created
// yet can't be marked. The menu holds only that, so the whole menu is hidden.
export function drawJunk(number: number|null|undefined, junk: boolean|null|undefined): void {
    typedElement("junk_banner", HTMLElement).classList.toggle("hidden", junk !== true);
    typedElement("record_menu", HTMLElement).classList.toggle("hidden", number == null || junk === true);
}

//
// TypeScript declarations. These won't appear in the final JavaScript.
//

export type PageInitResult = {
    authInfo: AuthInfo;
    eventDatas: Promise<EventData[]|null>;
}

interface EventLocation {
    name?: string|null;
    address?: string|null;
    description?: string|null;
}

export type LinkedIncident = {
    event_name?: string|null;
    event_id?: number|null;
    number?: number|null;
    summary?: string|null;
}

export type IncidentRanger = {
    handle?: string|null;
    role?: string|null;
}

export type VisitRanger = {
    handle?: string|null;
    role?: string|null;
}

// A Ranger on one of an Incident's attached Visits, rather than on the
// Incident's own roster.
export type IncidentVisitRanger = {
    handle?: string|null;
    role?: string|null;
    visit: number;
}

export type IncidentState = 'new'|'on_hold'|'dispatched'|'on_scene'|'closed'|'null';

export type Incident = {
    number?: number|null;
    event?: string|null;
    state?: IncidentState|null;
    priority?: number|null;
    summary?: string|null;
    created?: string|null;
    started?: string|null;
    last_modified?: string|null;
    version?: number|null;
    rangers?: IncidentRanger[]|null;
    incident_type_ids?: number[]|null;
    location?: EventLocation|null;
    report_entries?: ReportEntry[]|null;
    field_reports?: number[]|null;
    visits?: number[]|null;
    linked_incidents?: LinkedIncident[]|null;
    junk?: boolean|null;
}

export type FieldReport = {
    event?: string|null;
    number?: number|null;
    created?: string|null;
    version?: number|null;
    summary?: string|null;
    incident?: number|null;
    junk?: boolean|null;
    report_entries?: ReportEntry[]|null;
}


// The event-wide lists return these slimmed-down records, which carry what the
// list tables show but no report entries. A list item's summary falls back to
// the first line of the first non-system report entry.
export type IncidentListItem = {
    number?: number|null;
    event?: string|null;
    state?: IncidentState|null;
    priority?: number|null;
    summary?: string|null;
    created?: string|null;
    started?: string|null;
    last_modified?: string|null;
    rangers?: IncidentRanger[]|null;
    visit_rangers?: IncidentVisitRanger[]|null;
    incident_type_ids?: number[]|null;
    location?: EventLocation|null;
    field_reports?: number[]|null;
    visits?: number[]|null;
    junk?: boolean|null;
}

export type FieldReportListItem = {
    event?: string|null;
    number?: number|null;
    created?: string|null;
    last_modified?: string|null;
    summary?: string|null;
    incident?: number|null;
    author?: string|null;
    junk?: boolean|null;
}

export type VisitListItem = {
    number?: number|null;
    event?: string|null;
    created?: string|null;
    last_modified?: string|null;
    incident?: number|null;
    guest_preferred_name?: string|null;
    // Only present when there's no preferred name.
    guest_legal_name?: string|null;
    arrival_time?: string|null;
    departure_time?: string|null;
    resource_sitter?: string|null;
    resource_bed_id?: string|null;
    junk?: boolean|null;
}

export type Visit = {
    number?: number|null;
    event?: string|null;
    created?: string|null;
    last_modified?: string|null;
    version?: number|null;
    incident?: number|null;
    junk?: boolean|null;

    guest_preferred_name?: string|null;
    guest_legal_name?: string|null;
    guest_description?: string|null;
    guest_action_plan?: string|null;
    guest_camp_name?: string|null;
    guest_camp_address?: string|null;
    guest_camp_description?: string|null;
    guest_camp_contacts?: string|null;

    arrival_time?: string|null;
    arrival_method?: string|null;
    arrival_state?: string|null;
    arrival_reason?: string|null;
    arrival_belongings?: string|null;

    departure_time?: string|null;
    departure_method?: string|null;
    departure_state?: string|null;

    resource_sitter?: string|null;
    resource_bed_id?: string|null;
    resource_rest?: string|null;
    resource_clothes?: string|null;
    resource_pogs?: string|null;
    resource_food_bev?: string|null;
    resource_other?: string|null;

    rangers?: VisitRanger[]|null;
    report_entries?: ReportEntry[]|null;
}

export type EventData = {
    id: number,
    name: string,
    is_group?: boolean,
    parent_group?: number|null,
    map_url?: string|null,
    // Times (ISO 8601) before which camp locations, art locations, and the map
    // link are hidden from non-admins. Absent means no embargo.
    camp_locations_release?: string|null,
    art_locations_release?: string|null,
    map_url_release?: string|null,
    normalize_addresses?: boolean|null,
    // Whether this is the one event people most likely care about right now.
    is_active?: boolean|null,
}

export interface Attachment {
    name?: string|null;
    previewable?: boolean|null;
    // The media type the attachment is served with
    media_type?: string|null;
}

export interface ReportEntry {
    id?: number|null;
    created?: string|null;
    author?: string|null;
    frNum?: number|null,
    visitNum?: number|null,
    text?: string|null;
    system_entry?: boolean|null;
    stricken?: boolean|null;
    attachment?: Attachment|null;
}

export interface EventDayName {
    // "YYYY-MM-DD", a day in IMS's time zone
    date: string;
    name: string;
}

export interface IncidentType {
    id?: number|null;
    name?: string|null;
    hidden?: boolean|null;
    description?: string|null;
}

export type PlaceType = "art"|"camp"|"other"|"mv";

export type Place = {
    name?: string|null;
    location_string?: string|null;
    external_data?: BMArt|BMCamp|BMMV|OtherDest|null;

    type?: PlaceType|null;
    description?: string|null;
}

export type Places = Partial<Record<PlaceType, Place[]|null|undefined>>;

// The response from the places import endpoint, which pulls a place type from
// the Burning Man API server-side.
export type ImportPlacesResponse = {
    count: number;
}

export type BMArt = {
    name: string;
    location_string: string|null;

    description: string|null;
    artist: string|null;
    contact_email: string|null;
    hometown: string|null;
    category: string|null;
    program: string|null;
    donation_link: string|null;
    guided_tours: boolean|null;
    needs_volunteers: boolean|null;
    self_guided_tour_map: boolean|null;
    images: BMArtImage[]|null;
    location: BMArtLocation|null;
    uid: string;
    url: string|null;

    // https://api.burningman.org/docs#tag/Art-Installations
}

export type BMCamp = {
    name: string;
    location_string: string|null;

    description: string|null;
    contact_email: string|null;
    hometown: string|null;
    accepting_campers: boolean|null;
    images: BMCampImage[]|null;
    landmark: string|null;
    location: BMCampLocation|null;
    uid: string;
    url: string|null;
    year: number;

    // https://api.burningman.org/docs#tag/Theme-Camps
}

export type BMMV = {
    artist: string|null;
    contact_email: string|null;
    description: string|null;
    donation_link: string|null;
    hometown: string|null;
    images: BMMVImage[]|null;
    name: string;
    tags: string[]|null;
    uid: string;
    url: string|null;
    year: number;

    // https://api.burningman.org/docs#tag/Mutant-Vehicles
}

export type BMArtLocation = {
    hour: number|null;
    minute: number|null;
    distance: number|null;
    category: string|null;
    gps_latitude: number|null;
    gps_longitude: number|null;
}

export type BMCampLocation = {
    frontage: string|null;
    intersection: string|null;
    intersection_type: "@"|"&"|null;
    dimensions: string|null;
    exact_location: string|null;
}

export type BMArtImage = {
    thumbnail_url: string|null;
}

export type BMCampImage = {
    thumbnail_url: string|null;
}

export type BMMVImage = {
    thumbnail_url: string|null;
}

export type OtherDest = {
    name: string;
    location_string: string|null;
    description?: string|null;
}


export type UnauthenticatedAuthInfo = {
    authenticated: false,
}

export type AuthenticatedAuthInfo = {
    authenticated: true,
    user: string,
    admin: boolean,
    event_access?: Record<string, AuthInfoEventAccess>,
    // Whether this server permits deleting events (an admin-only, config-gated feature).
    event_deletion_allowed?: boolean,
    // Whether this server has a Burning Man API key, and so can pull an event's
    // places from that API.
    places_import_allowed?: boolean,
    // Whether the directory knows who is on duty, i.e. it's the Clubhouse.
    on_duty_available?: boolean,
}

export type AuthInfo = UnauthenticatedAuthInfo | AuthenticatedAuthInfo;

export type AuthInfoEventAccess = {
    event_id: number;
    readIncidents: boolean,
    writeIncidents: boolean,
    writeFieldReports: boolean,
    readVisits: boolean,
    writeVisits: boolean,
    attachFiles: boolean,
}

export type OnDutyRanger = {
    handle: string;
    position: string;
    // The Clubhouse pod the Ranger was out in, if any.
    pod?: OnDutyPod;
}

export type OnDutyPod = {
    id: number;
    // alpha, mentor, mitten, or shift
    type: string;
    // foot, bicycle, or vehicle
    transport: string;
    location?: string;
}

export type Personnel = {
    handle: string;
    directory_id?: number|null;
    // These are only the statuses that IMS actually reads from Clubhouse.
    // See https://github.com/burningmantech/ranger-ims-go/blob/master/directory/queries.sql
    status: "active"|"alpha"|"auditor"|"inactive extension"|"inactive"|"prospective";
}

// This is a simple wrapper to help with typing on BroadcastChannels. It's
// incomplete, e.g. no "addEventListener" implementation, so it may need
// expansion in the future.
interface BroadcastChannelTyped<T> extends EventTarget {
    postMessage(message: T): void;
    onmessage: ((this: BroadcastChannel, ev: MessageEvent<T>) => any) | null;
}

export type IncidentBroadcast = {
    // fields from SSE
    event_id?: number|null;
    incident_number?: number|null;
    // additional fields for use in BroadcastChannel
    update_all?: boolean;
}

export type FieldReportBroadcast = {
    // fields from SSE
    event_id?: number|null;
    field_report_number?: number|null;
    // additional fields for use in BroadcastChannel
    update_all?: boolean
}

export type VisitBroadcast = {
    // fields from SSE
    event_id?: number|null;
    visit_number?: number|null;
    // additional fields for use in BroadcastChannel
    update_all?: boolean
}

interface EditMap {
    [index: string]: EditMap|string|number;
}

export type FetchRes<T> = {
    resp: Response|null;
    json: T|null;
    err: string|null;
}

export interface Problem {
    type?: string|null;
    title?: string|null;
    status?: number|null;
    detail?: string|null;
    instance?: string|null;
    timestamp?: string|null;
}

interface DTAjax {
    reload(callback?: any, resetPaging?: boolean): void;
}

type DTData = Record<number, object>;

export interface DataTablesTable {
    // DataTables fires "info" once it has rewritten the table's info element.
    on(event: "info", callback: (event: object, dtSettings: object, info: HTMLElement) => void): unknown;
    on(event: string, callback: (event: object, dtSettings: object, json: object) => void): unknown;
    // The delegated form, for events on elements within the table's rows.
    on(event: string, selector: string, callback: (this: HTMLElement) => void): unknown;
    row: any;
    rows: any;
    data(): DTData;
    search: any;
    page: any;
    draw(paging?: boolean|"full-hold"|"full-reset"|"page"): unknown;
    ajax: DTAjax;
    processing(b: boolean): unknown;
}

declare let DataTable: any;

// This is fulfilled by FlatpickrJS.
declare let flatpickr: (selector: string|Node, opts: FlatpickrOptions)=>Flatpickr;

function newFlatpickrInternal(selector: string|Node, opts: FlatpickrOptions): Flatpickr {
    return flatpickr(selector, opts);
}

// flatpickr only knows the browser's own time zone, so a picker holds stand-in
// Dates whose browser-local wall clock reads what IMS's time zone does at the
// real instant. These convert between the two. A stand-in can't represent a
// wall-clock time that the browser's zone skips for DST, so such a time shifts
// by an hour, but that needs the browser and IMS to be in different zones.
export function toPickerDate(d: Date): Date {
    const p = zonedParts(d);
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, d.getMilliseconds());
}

export function fromPickerDate(d: Date): Date {
    const z = zonedDate(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
    return new Date(z.getTime() + d.getMilliseconds());
}

const pickerAltFormat = "display";
const pickerDateFormat = "Y-m-d H:i";

// How a date-time picker shows its (stand-in) date, e.g. "Burn Night Mon, Aug 25 @ 03:00".
function formatPickerDate(d: Date, format: string): string {
    if (format === pickerAltFormat) {
        const real = fromPickerDate(d);
        const name = dayName(real);
        const date = reportEntryDate(real);
        return name == null ? date : `${name} ${date}`;
    }
    // The hidden input's dateFormat. Nothing reads it but flatpickr itself.
    return `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())} ${padTwo(d.getHours())}:${padTwo(d.getMinutes())}`;
}

const monthPattern = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?(?:[\s,@]+(?:at\s+)?(\d{1,2}):(\d{2}))?\s*$/i;

// Parse what's typed into a date-time picker, as a picker stand-in Date. It
// takes the picker's own display format, with or without the day name and the
// year (the current one by default), and anything parseDateInput does, such as
// "2026-08-25 03:00". The time is optional, defaulting to midnight.
export function parsePickerInput(input: string): Date|undefined {
    const iso = parseDateInput(input);
    if (iso != null) {
        return toPickerDate(iso);
    }
    const match = input.trim().match(monthPattern);
    if (match == null) {
        return undefined;
    }
    const month = shortMonthNames.findIndex(
        (m: string): boolean => m.toLowerCase() === match[1]!.toLowerCase(),
    ) + 1;
    const day = parseInt10(match[2]!)!;
    const year = match[3] != null ? parseInt10(match[3])! : zonedParts(Date.now()).year;
    const hour = match[4] != null ? parseInt10(match[4])! : 0;
    const minute = match[5] != null ? parseInt10(match[5])! : 0;
    if (day < 1 || day > 31 || hour > 23 || minute > 59) {
        return undefined;
    }
    return toPickerDate(zonedDate(year, month, day, hour, minute));
}

// Make a date-time picker that shows and takes times in IMS's time zone. Its
// onChange gets real instants, not the picker's stand-in Dates. The day names
// show only if loadDayNames has finished before a date is set.
export function newFlatpickr(
    selector: string|Node, altInputId: string, onChange: FlatpickrEventFunc,
    startAtNow?: boolean, dialog?: HTMLDialogElement,
): Flatpickr {
    let fp: Flatpickr|undefined;
    // flatpickr takes unparseable input as clearing the date. Give it the date
    // it already has instead, so that a typo doesn't erase a saved time.
    const parseDate = (input: string, _format: string): Date|undefined => {
        const parsed = parsePickerInput(input);
        if (parsed != null || input.trim() === "" || fp == null) {
            return parsed;
        }
        if (fp.altInput != null) {
            controlHasError(fp.altInput);
        }
        setErrorMessage(`Couldn't read "${input}" as a date and time, so it wasn't saved. Try a format like "2026-08-25 15:00".`);
        return fp.selectedDates[0];
    };
    const picker = newFlatpickrInternal(selector, {
        ...(dialog == null ? {} : {appendTo: dialog, position: positionCalendarInDialog}),
        altInput: true,
        altFormat: pickerAltFormat,
        enableTime: true,
        allowInput: true,
        dateFormat: pickerDateFormat,
        formatDate: formatPickerDate,
        parseDate: parseDate,
        time_24hr: true,
        minuteIncrement: 1,
        now: toPickerDate(new Date()),
        onReady: function(_selectedDates: Date[], _dateStr: string, instance: Flatpickr): void {
            instance.altInput!.id = altInputId;
        },
        onOpen: function(_selectedDates: Date[], _dateStr: string, instance: Flatpickr): void {
            // This highlights "today" on the calendar.
            instance.now = toPickerDate(new Date());
            if (startAtNow) {
                startEmptyPickerAtNow(instance);
            }
        },
        onChange: function(selectedDates: Date[], dateStr: string, instance: Flatpickr): void {
            onChange(selectedDates.map(fromPickerDate), dateStr, instance);
        },
        // This lets us set the date even on manual data entry in the altInput field.
        onClose: function(_selectedDates: Date[], _dateStr: string, instance: Flatpickr): void {
            // On mobile, flatpickr shows a native picker that commits its own
            // value, and leaves the alt input hidden. It also ignores our
            // formatDate there, so the alt input holds altFormat's letters run
            // through flatpickr's tokens, which would parse as no date at all.
            if (instance.isMobile) {
                return;
            }
            instance.setDate(instance.altInput!.value, true, instance.config.altFormat!);
        },
    });
    fp = picker;
    if (dialog != null) {
        // The calendar is fixed to the viewport, so it has to follow its input
        // when the dialog's content scrolls. Scroll events don't bubble, hence
        // the capture.
        dialog.addEventListener("scroll", (): void => {
            if (picker.isOpen) {
                positionCalendarInDialog(picker);
            }
        }, true);
    }
    return picker;
}

// Places the calendar of a picker inside a modal <dialog>. A calendar at the
// end of <body> would be covered by the dialog, and one beside its input would
// be clipped by the dialog's scrolling content, so instead it's appended to the
// <dialog> itself, which doesn't scroll, and fixed to the viewport by the input.
function positionCalendarInDialog(instance: Flatpickr, positionElement?: HTMLElement): void {
    const calendar = instance.calendarContainer;
    const anchor = positionElement ?? instance.altInput ?? instance.input;
    if (calendar == null || anchor == null) {
        return;
    }
    const rect = anchor.getBoundingClientRect();
    // As in flatpickr's own positioning, measure the children, since the
    // calendar itself may not have been laid out yet.
    const height = Array.from(calendar.children)
        .reduce((sum: number, child: Element): number => sum + (child as HTMLElement).offsetHeight, 0);
    const spaceBelow = window.innerHeight - rect.bottom;
    const above = spaceBelow < height + 2 && rect.top > spaceBelow;
    calendar.style.position = "fixed";
    calendar.style.top = `${above ? Math.max(0, rect.top - height - 2) : rect.bottom + 2}px`;
    calendar.style.left = `${Math.max(0, Math.min(rect.left, window.innerWidth - calendar.offsetWidth))}px`;
    calendar.style.right = "auto";
    calendar.classList.toggle("arrowTop", !above);
    calendar.classList.toggle("arrowBottom", above);
}

// Point an unset picker at the current date and time, so that opening it lands
// on now rather than on today-at-noon. This deliberately selects nothing: the
// time only gets committed once the user picks a day, since flatpickr reads the
// hour/minute inputs when a date is selected.
function startEmptyPickerAtNow(instance: Flatpickr): void {
    if (instance.selectedDates.length > 0) {
        return;
    }
    const now = toPickerDate(new Date());
    instance.config.defaultHour = now.getHours();
    instance.config.defaultMinute = now.getMinutes();
    if (instance.hourElement != null && instance.minuteElement != null) {
        instance.hourElement.value = padTwo(now.getHours());
        instance.minuteElement.value = padTwo(now.getMinutes());
    }
    // The picker's idea of "this month" is fixed at construction, which goes
    // stale on a page that's been open across a month boundary.
    instance.jumpToDate(now, false);
}

// Set a flatpickr to the current date and time, saving via its onChange.
export function setFlatpickrToNow(element: FlatpickrHTMLInputElement): void {
    const fp = element._flatpickr;
    fp.setDate(toPickerDate(new Date()), true, fp.config.altFormat!);
}

// Unset a flatpickr's date, saving via its onChange.
export function clearFlatpickrDate(element: FlatpickrHTMLInputElement): void {
    element._flatpickr.clear(true);
}

type FlatpickrEventFunc = (selectedDates: Date[], dateStr: string, instance: Flatpickr) => void;

export interface FlatpickrOptions {
    // See https://flatpickr.js.org/options/

    altInput?: boolean;
    altFormat?: string;
    allowInput?: boolean;
    enableTime?: boolean;
    dateFormat?: string;
    formatDate?: (date: Date, format: string) => string;
    parseDate?: (input: string, format: string) => Date|undefined;
    time_24hr?: boolean;
    minuteIncrement?: number;
    // Where the calendar goes in the DOM, by default the end of <body>.
    appendTo?: HTMLElement;
    position?: string|((instance: Flatpickr, positionElement?: HTMLElement) => void);
    defaultHour?: number;
    defaultMinute?: number;
    now?: Date;
    onOpen?: FlatpickrEventFunc|FlatpickrEventFunc[];
    onClose?: FlatpickrEventFunc|FlatpickrEventFunc[];
    onReady?: FlatpickrEventFunc|FlatpickrEventFunc[];
    onChange?: FlatpickrEventFunc|FlatpickrEventFunc[];
}

export interface Flatpickr {
    config: FlatpickrOptions;
    selectedDates: Date[];
    input?: FlatpickrHTMLInputElement;
    altInput?: HTMLInputElement;
    isMobile?: boolean;
    hourElement?: HTMLInputElement;
    minuteElement?: HTMLInputElement;
    calendarContainer?: HTMLElement;
    isOpen?: boolean;
    // The calendar marks this day as "today".
    now?: Date;
    setDate(date: Date|string|Date[], triggerChange: boolean, dateStrFormat: string): void;
    clear(triggerChange: boolean): void;
    parseDate(date: string|number, format: string): Date;
    jumpToDate(date: Date|string, triggerChange: boolean): void;
}

export interface FlatpickrHTMLInputElement extends HTMLInputElement {
    _flatpickr: Flatpickr;
}
