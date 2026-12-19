export type Route = "facebook" | "instagram" | "tiktok" | "x" | "youtube";

function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw Error("Expected object");
	return value as Record<string, unknown>;
}

function text(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

function flag(value: unknown) {
	if (value === undefined) return false;
	if (typeof value !== "boolean") throw Error("Invalid flag");
	return value;
}

function utc(value: unknown) {
	if (!text(value)) return null;
	const ms = Date.parse(value);
	if (!Number.isFinite(ms)) return null;
	const iso = new Date(ms).toISOString();
	return iso === value || iso.replace(".000Z", "Z") === value ? iso : null;
}

function publication(route: Route, row: Record<string, unknown>) {
	switch (route) {
		case "facebook":
			return utc(row.posted);
		case "instagram":
			return utc(row.taken_at);
		case "youtube":
			return utc(row.published);
		case "tiktok": {
			const seconds = row.create_time;
			if (
				typeof seconds !== "number" ||
				!Number.isSafeInteger(seconds) ||
				seconds < 0 ||
				seconds > 253402300799
			)
				return null;
			return new Date(seconds * 1000).toISOString();
		}
		case "x": {
			const stamp = row.createdAt;
			if (!text(stamp)) return null;
			const date = new Date(stamp);
			if (!Number.isFinite(date.getTime())) return null;
			const [day, num, month, year, time] = date.toUTCString().split(" ");
			return stamp ===
				`${day.slice(0, 3)} ${month} ${num} ${time} +0000 ${year}`
				? date.toISOString()
				: null;
		}
	}
}

// Inspect one decoded response. Never promote a search hit to a reviewed record.
export function audit(route: Route, body: unknown) {
	const page = object(body);
	if ("error" in page) throw Error("Provider error");
	const data = page.data === undefined ? {} : object(page.data);
	const meta = data.meta === undefined ? {} : object(data.meta);
	if (
		route === "tiktok" &&
		((page.code !== undefined && page.code !== 200) ||
			(data.status_code !== undefined && data.status_code !== 0))
	)
		throw Error("TikTok error");
	const top = flag(page.partial);
	const nested = flag(meta.partial);
	const partial = top || nested;
	const rows =
		route === "tiktok"
			? data.search_item_list
			: route === "x"
				? page.tweets
				: page.rows;
	if (!Array.isArray(rows)) throw Error("Missing result list");
	const cursor = route === "tiktok" ? data.cursor : page.next_cursor;
	let more = text(cursor);
	if (route === "tiktok" || route === "x") {
		const marker = route === "tiktok" ? data.has_more : page.has_more;
		if (marker !== 0 && marker !== 1 && typeof marker !== "boolean")
			throw Error("Missing continuation flag");
		more = Boolean(marker);
		if (
			more &&
			!text(cursor) &&
			!(
				route === "tiktok" &&
				typeof cursor === "number" &&
				Number.isSafeInteger(cursor) &&
				cursor >= 0
			)
		)
			throw Error("Missing cursor");
	} else if (cursor != null && !text(cursor)) throw Error("Invalid cursor");
	const field = {
		facebook: "text",
		instagram: "caption",
		x: "text",
		tiktok: "desc",
		youtube: null,
	}[route];
	const ids = new Set<string>();
	const items = rows.map((raw) => {
		const row =
			route === "tiktok" ? object(object(raw).aweme_info) : object(raw);
		const id =
			route === "tiktok"
				? row.aweme_id
				: route === "youtube"
					? row.video_id
					: row.id;
		if (!text(id)) throw Error("Missing string ID");
		ids.add(id);
		return {
			id,
			published: publication(route, row),
			hasText: field !== null && text(row[field]),
		};
	});
	return { route, partial, more, duplicates: items.length - ids.size, items };
}
