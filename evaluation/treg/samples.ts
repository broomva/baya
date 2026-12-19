import { audit, type Route } from "./audit";

const range = (size: number) =>
	Array.from({ length: size }, (_, i) => String(i + 1));
const instant = "2030-01-01T00:00:00Z";
export const samples: [Route, unknown][] = [
	[
		"facebook",
		{
			rows: range(10).map((id) => ({
				id,
				posted: instant,
				text: id === "1" ? null : "Garden notice",
			})),
			next_cursor: "f2",
		},
	],
	[
		"instagram",
		{
			rows: range(12).map((id) => ({
				id,
				taken_at: instant,
				caption: "Garden notice",
			})),
			partial: true,
			next_cursor: null,
		},
	],
	[
		"tiktok",
		{
			data: {
				search_item_list: range(5).map((aweme_id) => ({
					aweme_info: {
						aweme_id,
						create_time: 1893456000,
						desc: "Garden notice",
					},
				})),
				cursor: 5,
				has_more: 1,
			},
		},
	],
	[
		"x",
		{
			tweets: range(20).map((id) => ({
				id,
				createdAt: "Tue Jan 01 00:00:00 +0000 2030",
				text: "Garden notice",
			})),
			has_more: true,
			next_cursor: "x2",
		},
	],
	[
		"youtube",
		{
			rows: range(20).map((video_id) => ({
				video_id,
				title: "Garden notice",
				published: Number(video_id) <= 16 ? "2 weeks ago" : null,
			})),
			next_cursor: "y2",
		},
	],
];

if (import.meta.main) {
	for (const [route, body] of samples) {
		const { items, ...report } = audit(route, body);
		console.log(
			JSON.stringify({
				...report,
				rows: items.length,
				dated: items.filter((item) => item.published).length,
				withText: items.filter((item) => item.hasText).length,
			}),
		);
	}
}
