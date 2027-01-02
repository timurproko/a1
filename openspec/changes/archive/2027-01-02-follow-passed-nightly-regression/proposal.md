# Follow the passed nightly regression

## Why

The only scheduled Publish try on January 2 arrived seven minutes before Full regression passed. No later try arrived to start publication, even though the day's regression succeeded.

## What Changes

- Adopt the shared nightly gate's success-following mode in the existing publisher. A regression completion is the primary trigger and the existing schedule is the fallback.
- Publish the gate's tested commit, keep registry publication serialized without replacing queued runs, and triage both nightly triggers.

## Capabilities

### Modified Capabilities

- `development-validation`: nightly publication follows the successful Full regression and shared triage covers both triggers.

## Impact

The existing npm publisher identity, manual channels, validation lanes, and package checks stay in place. The approved adoption builds on the merged MyWorkflows pull request #143.
