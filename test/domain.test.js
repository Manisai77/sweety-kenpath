import test from 'node:test';
import assert from 'node:assert/strict';
import {validDate,todayIn,reportRanges,validateReading} from '../server/domain.js';

test('calendar dates validate strictly, including leap days',()=>{
  assert.equal(validDate('2024-02-29'),true);
  for(const invalid of ['2026-02-29','2026-04-31','2026-00-01','2026-1-01','tomorrow',null])
    assert.equal(validDate(invalid),false);
});
test('previous month ends correctly in a leap year and across New Year',()=>{
  assert.deepEqual(reportRanges('2024-03-04'),{
    daily:['2024-03-04','2024-03-04'],
    monthToDate:['2024-03-01','2024-03-04'],
    monthly:['2024-02-01','2024-02-29']});
  assert.deepEqual(reportRanges('2026-01-02').monthly,['2025-12-01','2025-12-31']);
});
test('the application day follows the configured timezone',()=>{
  const instant=new Date('2026-12-07T20:00:00Z');
  assert.equal(todayIn('Asia/Kolkata',instant),'2026-12-08');
  assert.equal(todayIn('UTC',instant),'2026-12-07');
});
test('glucose and slot validations enforce the assignment rules',()=>{
  const today='2026-12-08';
  const reading={date:today,slot:1,glucose:100};
  for(const glucose of [40,100,600]) assert.equal(validateReading({...reading,glucose},today),null);
  for(const glucose of [39,601,100.5,'100',null,'']) assert.ok(validateReading({...reading,glucose},today));
  assert.match(validateReading({...reading,date:'2026-12-09'},today),/future/);
  assert.match(validateReading({...reading,slot:5},today),/four time slots/);
});
