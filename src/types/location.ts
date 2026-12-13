export interface BusinessLocation {
  countryCode: string;
  countryName: string;
  postalCode?: string;
  stateCode?: string;
  stateName?: string;
  municipalityCode?: string;
  municipalityName?: string;
  localityCode?: string;
  localityName?: string;
  settlementCode?: string;
  settlementName?: string;
  settlementType?: string;
  street?: string;
  exteriorNumber?: string;
  interiorNumber?: string;
  references?: string;
  source?: 'INEGI' | 'user_input';
  catalogVersion?: string;
}

export interface LocationOption { code: string; name: string; type?: string }
