import { Controller, Get, Header, NotFoundException, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { catalog, clientForms, complianceFor, getCountry, getService, listCountries, listServices, NATIONALITY_CODES, serviceFor } from '@firmli/visa-core';
import { Allow } from '../common/principal';

/** Read-only reference data: the same for every agency, so it can be cached by callers. */
@ApiTags('Catalogue') @ApiBearerAuth() @ApiSecurity('api-key') @ApiSecurity('oauth2')
@Controller({ path: 'catalog', version: '1' })
export class CatalogController {
  @Get('countries') @Allow({ scopes: ['catalog:read'] }) @Header('Cache-Control', 'private, max-age=300')
  @ApiOperation({ summary: 'Destination countries with their service categories and who may file there' })
  countries() {
    return listCountries().map((c) => {
      const a = catalog.agents[c.id]!;
      const duties = (a.duties as unknown as [string, string, string][]).map(([title, detail, figure]) => ({ title, detail, figure }));
      return { ...c, services: listServices({ countryId: c.id }).length, agents: { ...a, duties } };
    });
  }

  @Get('compliance/:countryId') @Allow({ scopes: ['catalog:read'] }) @Header('Cache-Control', 'private, max-age=300')
  @ApiOperation({ summary: 'After-approval rules of one country, grouped by who they apply to' })
  compliance(@Param('countryId') countryId: string) {
    const rules = catalog.compliance[countryId];
    if (!getCountry(countryId) || !rules) throw new NotFoundException('Country not found');
    return catalog.complianceGroups.map((g) => ({ ...g, rules: (rules[g.id] ?? []).map(([title, detail, figure]) => ({ title, detail, figure })) }));
  }

  @Get('forms') @Allow({ scopes: ['catalog:read'] }) @Header('Cache-Control', 'private, max-age=300')
  @ApiOperation({ summary: 'Every form the services use, with its authority and official page' })
  forms() {
    return Object.entries(catalog.forms).map(([code, f]) => ({
      code, title: f.title, authority: f.authority, officialUrl: f.url, filledBy: f.filledBy,
      services: catalog.services.filter((s) => s.forms.includes(code)).length,
    }));
  }

  @Get('services') @Allow({ scopes: ['catalog:read'] }) @Header('Cache-Control', 'private, max-age=300')
  @ApiQuery({ name: 'countryId', required: false, example: 'CA' })
  @ApiQuery({ name: 'category', required: false, example: 'study' })
  @ApiQuery({ name: 'q', required: false, description: 'Text to find in the service name' })
  @ApiOperation({ summary: 'Services, filtered by country, category or text' })
  services(@Query('countryId') countryId?: string, @Query('category') category?: string, @Query('q') q?: string) {
    return listServices({ countryId, category, q: q?.slice(0, 80) }).map((s) => ({
      id: s.id, countryId: s.countryId, name: s.name, who: s.who, base: s.base, categories: s.categories, employerLed: s.employerLed,
      requiredDocuments: s.required.length, clientForms: clientForms(s).length,
    }));
  }

  @Get('services/:id') @Allow({ scopes: ['catalog:read'] }) @Header('Cache-Control', 'private, max-age=300')
  @ApiOperation({ summary: 'One service with its document checklist, forms and compliance rules' })
  @ApiQuery({ name: 'nationality', required: false, example: 'IN', description: 'ISO country code. Leaves out documents that are only asked from other nationalities.' })
  service(@Param('id') id: string, @Query('nationality') nationality?: string) {
    const found = getService(id);
    if (!found) throw new NotFoundException('Service not found');
    const s = serviceFor(found, nationality && NATIONALITY_CODES.includes(nationality) ? nationality : null);
    const doc = (key: string, required: boolean) => ({ key, required, ...catalog.documents[key]! });
    return {
      id: s.id, name: s.name, who: s.who, base: s.base, employerLed: s.employerLed,
      country: getCountry(s.countryId),
      documents: [...s.required.map((k) => doc(k, true)), ...s.optional.map((k) => doc(k, false))],
      forms: s.forms.map((code) => ({ code, title: catalog.forms[code]!.title, authority: catalog.forms[code]!.authority, officialUrl: catalog.forms[code]!.url, filledBy: catalog.forms[code]!.filledBy })),
      compliance: complianceFor(s),
    };
  }
}
