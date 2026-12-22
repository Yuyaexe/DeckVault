import { NextRequest, NextResponse } from "next/server";

const API = "https://api.pokemontcg.io/v2";

function tcgdexSetsUrl(locale: "en" | "pt"): string {
  return locale === "pt"
    ? "https://api.tcgdex.net/v2/pt/sets"
    : "https://api.tcgdex.net/v2/en/sets";
}

async function tcgdexSetsResponse(locale: "en" | "pt" = "en") {
  const fallback = await fetch(tcgdexSetsUrl(locale), {
    next: { revalidate: 3600 },
  });
  if (!fallback.ok) {
    return NextResponse.json({ sets: [] }, { status: fallback.status });
  }
  const sets = (await fallback.json()) as Array<{
    id: string;
    name: string;
    cardCount?: { official?: number };
  }>;
  return NextResponse.json({
    sets: sets.map((set) => ({
      id: set.id,
      name: set.name,
      series: null,
      printedTotal: set.cardCount?.official ?? null,
    })),
  });
}

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get("locale") === "pt" ? "pt" : "en";
  if (locale === "pt") {
    try {
      return await tcgdexSetsResponse("pt");
    } catch {
      return NextResponse.json({ sets: [] }, { status: 502 });
    }
  }

  const headers: HeadersInit = {
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) DeckVault/0.2.24",
  };
  const key = process.env.POKEMON_TCG_API_KEY;
  if (key) headers["X-Api-Key"] = key;

  try {
    const response = await fetch(`${API}/sets?pageSize=250&orderBy=-releaseDate`, {
      headers,
      next: { revalidate: 3600 },
    });
    if (!response.ok) {
      return tcgdexSetsResponse("en");
    }
    const data = (await response.json()) as {
      data?: Array<{ id: string; name: string; series?: string; printedTotal?: number }>;
    };
    return NextResponse.json({
      sets: (data.data ?? []).map((set) => ({
        id: set.id,
        name: set.name,
        series: set.series ?? null,
        printedTotal: set.printedTotal ?? null,
      })),
    });
  } catch {
    try {
      return await tcgdexSetsResponse("en");
    } catch {
      return NextResponse.json({ sets: [] }, { status: 502 });
    }
  }
}
