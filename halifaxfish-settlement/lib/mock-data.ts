import { CatchRecord, AuctionBid, BuyerInfo, FishermanInfo } from "./types";

export const MOCK_FISHERMAN: FishermanInfo = {
  id: "F-001",
  name: "James MacNeil",
  licenseNumber: "NS-LIC-2024-0471",
  vesselName: "Mary Kathleen",
  vesselId: "HFX-VES-0099",
  phone: "+1 (902) 555-0132",
  email: "j.macneil@seafisher.ca",
  bankAccountHint: "4821",
};

export const MOCK_DOMESTIC_BUYER: BuyerInfo = {
  id: "B-001",
  name: "Ryan Chiasson",
  companyName: "Maritime Fresh Co.",
  licenseNumber: "NS-BUY-2024-0112",
  phone: "+1 (902) 555-0287",
  email: "r.chiasson@maritimefresh.ca",
  isInternationalExporter: false,
  preferredPaymentMethod: "interac",
};

export const MOCK_EXPORT_BUYER: BuyerInfo = {
  id: "B-002",
  name: "Wei Zhang",
  companyName: "Pacific Rim Seafood Imports Ltd.",
  licenseNumber: "NS-BUY-2024-0334",
  phone: "+1 (604) 555-0741",
  email: "w.zhang@pacificrimseafood.com",
  isInternationalExporter: true,
  preferredPaymentMethod: "escrow",
};

export const MOCK_CATCH: CatchRecord = {
  catchId: "CATCH-2024-HFX-00417",
  species: "lobster",
  speciesLabel: "Atlantic Lobster (Homarus americanus)",
  grade: "A",
  estimatedWeightKg: 245.0,
  landingDate: new Date().toISOString(),
  vesselId: "HFX-VES-0099",
  qrCodeData: JSON.stringify({
    catchId: "CATCH-2024-HFX-00417",
    vessel: "HFX-VES-0099",
    fisherman: "F-001",
    timestamp: new Date().toISOString(),
    checksum: "abc123",
  }),
  fisherman: MOCK_FISHERMAN,
  notes: "Trap-caught, live, Grade A. Landed at Pier 21.",
};

export const MOCK_WINNING_BID_DOMESTIC: AuctionBid = {
  bidId: "BID-2024-0912",
  catchId: "CATCH-2024-HFX-00417",
  buyer: MOCK_DOMESTIC_BUYER,
  bidPricePerKg: 18.5,
  bidTimestamp: new Date().toISOString(),
  isWinningBid: true,
};

export const MOCK_WINNING_BID_EXPORT: AuctionBid = {
  bidId: "BID-2024-0913",
  catchId: "CATCH-2024-HFX-00417",
  buyer: MOCK_EXPORT_BUYER,
  bidPricePerKg: 21.0,
  bidTimestamp: new Date().toISOString(),
  isWinningBid: true,
};
