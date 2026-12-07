import { NextRequest, NextResponse } from "next/server";
import { soda } from "@/lib/nycSoda";

export async function GET(request: NextRequest) {
  const bin = request.nextUrl.searchParams.get("bin");

  if (!bin || !/^\d{7}$/.test(bin)) {
    return NextResponse.json(
      { error: "A valid 7-digit BIN is required." },
      { status: 400 },
    );
  }

  try {
    const violations = await soda(
      "hex3-52q6",
      {
        $select: [
          "bin",
          "boro",
          "house_number",
          "street",
          "issue_date",
          "violation_type_code",
          "violation_type",
          "violation_number",
          "violation_category",
          "description",
          "disposition_date",
          "disposition_comments",
          "ecb_number",
        ].join(","),
        $where: `bin='${bin}'`,
        $order: "issue_date DESC",
        $limit: "50",
      },
      { revalidate: 3600 },
    );

    return NextResponse.json(violations);
  } catch (error) {
    console.error("violations failed:", error);
    return NextResponse.json(
      { error: "Could not load violations right now." },
      { status: 500 },
    );
  }
}
