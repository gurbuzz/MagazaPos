export async function findReceipt(receiptNo: string): Promise<any | null> {
  const res = await fetch(`/api/sales/receipt?${new URLSearchParams({ receiptNo })}`)
  const data = await res.json()
  if (res.status === 404) return null
  if (!res.ok) throw new Error(data.error || 'Fiş arama başarısız.')
  return data
}
