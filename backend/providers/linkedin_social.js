export default {
  authUrl: 'https://www.linkedin.com/oauth/v2/authorization',
  tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
  scopes: 'w_member_social r_basicprofile w_member_social r_organization_social rw_organization_admin w_organization_social r_member_postAnalytics r_member_profileAnalytics r_1st_connections_size',
  clientIdEnv: 'LINKEDIN_SOCIAL_CLIENT_ID',
  clientSecretEnv: 'LINKEDIN_SOCIAL_CLIENT_SECRET',
  fieldMap: (data) => {
    const expiresIn = data.expires_in || data.expires;
    const expiresAt = expiresIn ? Date.now() + (expiresIn * 1000) : null;
    return {
      linkedin_social_token: data.access_token,
      linkedin_social_expires_at: expiresAt,
      token_expires_at: expiresAt
    };
  },
  postAuthFetch: async (accessToken, axios) => {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'LinkedIn-Version': '202505'
    };

    const meHeaders = {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0'
    };

    // Use /v2/me for member profile retrieval (works with r_basicprofile scope)
    const meRes = await axios.get('https://api.linkedin.com/v2/me', { headers: meHeaders });
    const meData = meRes.data;
    const memberId = meData.id;

    const firstName = meData.localizedFirstName || meData.firstName?.localized?.en_US || '';
    const lastName = meData.localizedLastName || meData.lastName?.localized?.en_US || '';
    const personalName = `${firstName} ${lastName}`.trim() || 'Personal Profile';
    const personalUrn = `urn:li:person:${memberId}`;

    const personalInfo = [{ name: personalName, urn: personalUrn, pic: null }];

    try {
      // Use /rest/ version for ACLs
      const orgsAclUrl = 'https://api.linkedin.com/rest/organizationAcls?q=roleAssignee&role=ADMINISTRATOR&state=APPROVED';
      const orgsAclRes = await axios.get(orgsAclUrl, { headers });
      const urns = (orgsAclRes.data.elements || []).map(el => el.organization);

      const organizations = await Promise.all(urns.map(async (urn) => {
        try {
          const id = urn.split(':').pop();
          const url = `https://api.linkedin.com/rest/organizations/${id}`;

          const res = await axios.get(url, { headers });
          const data = res.data;
          const name = data.localizedName || data.vanityName || urn;

          return { name, urn, pic: null };
        } catch (e) {
          return { name: urn, urn, pic: null };
        }
      }));

      return {
        linkedin_social_urn: memberId,
        LINKEDIN_PAGE_URN: JSON.stringify(organizations),
        LINKEDIN_PERSONAL_INFO: JSON.stringify(personalInfo),
        linkedin_social_personal_urn: JSON.stringify(personalInfo)
      };
    } catch (err) {
      console.error('[LinkedIn PostAuth] Organization fetch failed:', err.response?.data || err.message);
      return {
        linkedin_social_urn: memberId,
        LINKEDIN_PAGE_URN: '[]',
        LINKEDIN_PERSONAL_INFO: JSON.stringify(personalInfo),
        linkedin_social_personal_urn: JSON.stringify(personalInfo)
      };
    }
  }
};

