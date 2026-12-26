import type { RawEmailInput } from "./triage";

export function getDemoSyncPool(
  partnerAEmail: string,
  partnerBEmail: string
): RawEmailInput[] {
  return [
    {
      gmailMessageId: "demo_sync_hvac_01",
      accountRole: "partner_b",
      accountEmail: partnerBEmail,
      senderName: "ClearAir Heating & Cooling",
      senderEmail: "dispatch@clearairhvac.com",
      subject: "Confirmed: Winter Furnace Tune-Up & Filter Replacement",
      body: "Hi David, your winter furnace inspection and filter swap is confirmed for December 19, 2026 at 10:00 AM (arrival window 10:00 AM - 12:00 PM). Estimated service total is $145.00. Please ensure basement utility closet access is clear before our technician arrives. Confirmation #CA-88412.",
      receivedAt: "2026-12-12T17:40:00Z",
    },
    {
      gmailMessageId: "demo_sync_dinner_02",
      accountRole: "partner_a",
      accountEmail: partnerAEmail,
      senderName: "Elena & Sam Park",
      senderEmail: "elena.park@gmail.com",
      subject: "RSVP: New Year's Eve Fireside Potluck Dinner",
      body: "Hey Maya and David! We're hosting a cozy NYE potluck dinner on December 31, 2026 at 6:30 PM. Location: 418 Maple Ridge Ln. Could you RSVP by December 18 and let us know if you'd like to bring dessert or sparkling cider?",
      receivedAt: "2026-12-12T16:15:00Z",
    },
    {
      gmailMessageId: "demo_sync_delivery_03",
      accountRole: "partner_b",
      accountEmail: partnerBEmail,
      senderName: "The Home Depot",
      senderEmail: "orders@homedepot.com",
      subject: "Out for Delivery: Smart Thermostat & Weatherstripping Kit",
      body: "Your Home Depot order #HD-903412 has shipped via UPS (tracking 1Z999AA10123456784) and is scheduled to arrive December 15, 2026. Adult signature required upon delivery for the Nest Learning Thermostat bundle ($268.00).",
      receivedAt: "2026-12-12T15:05:00Z",
    },
    {
      gmailMessageId: "demo_sync_tax_04",
      accountRole: "partner_a",
      accountEmail: partnerAEmail,
      senderName: "County Tax Collector",
      senderEmail: "notices@countytax.gov",
      subject: "Reminder: 2026-27 Property Tax Installment Notice",
      body: "This is a courtesy reminder regarding your residential property tax installment. Amount due: $2,140.00 by December 28, 2026. If your mortgage lender pays via escrow, please confirm the disbursement on your escrow statement. Policy #TAX-77402.",
      receivedAt: "2026-12-12T13:22:00Z",
    },
  ];
}
