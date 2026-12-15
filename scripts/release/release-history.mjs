const SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
// Performance: discard patches inside gh, before Node buffers stdout, without dropping any equivalence evidence.
// Security: retain malformed parent types so the resolver's array check still refuses them.
const COMMIT_METADATA = "{sha, commit: {tree: {sha: .commit.tree.sha}, message: .commit.message, "
  + "author: .commit.author, committer: .commit.committer}, "
  + "parents: (.parents | if type == \"array\" then [.[] | {sha}] else . end)}";
// Compatibility: the historical rewrite removed this exact automation identity, not arbitrary co-authors.
const REMOVED_ATTRIBUTION = /^Co-authored-by: Copilot <223556219\+Copilot@users\.noreply\.github\.com>$/iu;

function normalizedMessage(message) {
  return message.split("\n").filter(line => !REMOVED_ATTRIBUTION.test(line)).join("\n")
    .replace(/\n{3,}/gu, "\n\n").trimEnd();
}

function actor(value) {
  if (!value || [value.name, value.email, value.date].some(part => typeof part !== "string" || !part)
    || !Number.isFinite(Date.parse(value.date))) throw new Error("missing commit identity or timestamp");
  return JSON.stringify([value.name, value.email, value.date]);
}

/** Resolves only proven historical metadata rewrites; it grants no current-source publication authority. */
export function createReleaseHistoryResolver(gh, repository, onRecovery = () => {}) {
  const records = new Map();
  const equivalents = new Map();
  const read = (path, projection) => {
    try { return JSON.parse(gh(["api", "-H", "Accept: application/vnd.github+json",
      ...(projection ? ["--jq", projection] : []), `repos/${repository}/${path}`])); }
    catch { throw new Error("GitHub historical evidence unavailable"); }
  };
  const commitRecord = sha => {
    if (!SHA.test(sha ?? "")) throw new Error("invalid historical commit SHA");
    if (records.has(sha)) return records.get(sha);
    const value = read(`commits/${sha}`, COMMIT_METADATA);
    if (value?.sha !== sha || !SHA.test(value.commit?.tree?.sha ?? "") || typeof value.commit?.message !== "string"
      || !Array.isArray(value.parents) || value.parents.some(parent => !SHA.test(parent?.sha ?? ""))) {
      throw new Error("invalid historical commit evidence");
    }
    actor(value.commit.author); actor(value.commit.committer);
    records.set(sha, value);
    return value;
  };
  return commit => {
    try {
      const current = commitRecord(commit);
      const subject = current.commit.message.split("\n")[0];
      const references = [...subject.matchAll(/\(#([1-9]\d*)\)/gu)];
      const number = references.length === 1 && subject.endsWith(references[0][0]) ? Number(references[0][1]) : NaN;
      if (!Number.isSafeInteger(number)) throw new Error("no unique terminal squash-subject PR reference");
      const pull = read(`pulls/${number}`);
      if (pull?.number !== number || pull.state !== "closed" || pull.merged !== true
        || typeof pull.merged_at !== "string" || !Number.isFinite(Date.parse(pull.merged_at)) || pull.base?.ref !== "develop"
        || pull.base?.repo?.full_name?.toLowerCase() !== repository.toLowerCase()
        || !SHA.test(pull.merge_commit_sha ?? "") || typeof pull.title !== "string" || !pull.title.trim()
        || pull.html_url !== `https://github.com/${repository}/pull/${number}`) {
        throw new Error("subject reference is not a merged PR into this repository's develop branch");
      }
      const original = commitRecord(pull.merge_commit_sha);
      if (current.commit.tree.sha !== original.commit.tree.sha) throw new Error("commit tree differs");
      for (const field of ["author", "committer"]) {
        if (actor(current.commit[field]) !== actor(original.commit[field])) throw new Error(`commit ${field} identity or timestamp differs`);
      }
      if (current.parents.length !== original.parents.length || current.parents.some((parent, index) => {
        const expected = original.parents[index].sha;
        return parent.sha !== expected && equivalents.get(parent.sha) !== expected;
      })) throw new Error("ordered parents differ without prior equivalence proof");
      if (normalizedMessage(current.commit.message) !== normalizedMessage(original.commit.message)) {
        throw new Error("commit message differs beyond recognized attribution cleanup");
      }
      equivalents.set(commit, original.sha);
      onRecovery(`Recovered historical PR #${number} for ${commit.slice(0, 12)} from verified merge ${original.sha.slice(0, 12)}.`);
      return pull;
    } catch (error) {
      throw new Error(`commit ${commit} has 0 unique merged pull request associations; historical recovery refused: ${error.message}`);
    }
  };
}
