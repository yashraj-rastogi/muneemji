import { afterEach, expect, test, vi } from 'vitest';
import { callGeminiApi, failure, BillExtractSchema } from '../api/_lib/gemma';

afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup() {
  vi.stubEnv('GEMINI_API_KEY','test-only');
  vi.spyOn(console,'warn').mockImplementation(()=>{});
  const request=vi.fn();
  vi.stubGlobal('fetch',request);
  return request;
}
const success=()=>Response.json({candidates:[{content:{parts:[
  {thought:true,text:'discard'}, {text:'{"items":'}, {text:'[]}'}
]}}]});

test('joins final parts after skipping reasoning and validates both attempts',async()=>{
  const request=setup().mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:'{}'}]}}]}))
    .mockResolvedValueOnce(success());
  expect((await callGeminiApi(BillExtractSchema,'test')).items).toEqual([]);
  expect(request).toHaveBeenCalledTimes(2);
});

test.each([[400,'API_KEY_INVALID','invalid_key'],[403,'API_KEY_SERVICE_BLOCKED','key_restricted'],
  [403,'','permission_denied'],[429,'','rate_limit'],[404,'','model_unavailable'],[503,'','provider_unavailable']] as const)
  ('maps %i %s safely', async (status,reason,code)=>{
    const request=setup().mockImplementation(async()=>Response.json({error:{message:'private',details:[{reason}]}},{status}));
    const result=await callGeminiApi(BillExtractSchema,'private').catch(failure);
    expect(result).toMatchObject({code});
    expect(JSON.stringify(result)).not.toContain('private');
    if(status===403) expect(request).toHaveBeenCalledTimes(1);
  });

test('image requests have a separate bounded deadline', async()=>{
  setup().mockResolvedValueOnce(success());
  vi.stubEnv('GEMMA_IMAGE_TIMEOUT_MS','90000');
  const deadlines=vi.spyOn(globalThis,'setTimeout');
  await callGeminiApi(BillExtractSchema,'read','YWJj');
  expect(deadlines).toHaveBeenCalledWith(expect.any(Function),38000);
});
