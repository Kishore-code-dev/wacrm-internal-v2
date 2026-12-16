import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json(
    { disabled: true, error: 'Instagram webhook is disabled. Only WhatsApp is active.' },
    { status: 403 },
  );
}

export async function POST() {
  return NextResponse.json({ status: 'disabled', disabled: true, count: 0 }, { status: 200 });
}
