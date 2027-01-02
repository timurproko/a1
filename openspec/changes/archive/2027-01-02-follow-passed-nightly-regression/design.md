# Design

## Context

The existing nightly gate treated a completed regression of any result as enough to admit a scheduled try. A1 selected the branch tip at publication time, which could differ from the tested head. GitHub did not create a later scheduled try on January 2.

## Decisions

- Subscribe the trusted `publish.yml` to the completed `Full regression` event. Both it and the existing scheduled tries use `after_success` on the shared gate with the existing Warsaw cutoff. The gate alone validates the upstream run and makes a single claim per night.
- Bind the nightly source to the gate's `tested_sha` without falling back to the branch head. The existing dispatch and release wrappers retain their independent source checks.
- Keep the existing registry concurrency group and enable its queue for both nightly and existing callers. The workflow filename, `npm-publish` environment, and package checks do not change.
- Forward completed Publish runs from either nightly trigger to shared triage. Keep automatic runner recovery restricted to scheduled Full regression.

The 06:00 Warsaw target still depends on GitHub runner availability and the time needed by regression and publication. Verification uses the shared gate's replay and static adopter tests, not a live publication.
