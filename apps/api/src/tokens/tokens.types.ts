/** `ApiToken` shape of contract §7; never carries the hash. */
export interface ApiTokenDto {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** `POST /tokens` response: the plaintext token is only returned here. */
export interface CreatedApiTokenDto {
  token: string;
  item: ApiTokenDto;
}
