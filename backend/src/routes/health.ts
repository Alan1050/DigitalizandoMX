export function health() {
  return Response.json({ data: { status: 'ok', service: 'digitalizandomx-api' } });
}
