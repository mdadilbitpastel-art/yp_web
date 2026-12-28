import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { applyConfirmedSave, setCachedJobSaved, toSearchTerm, uniqueJobs } from "./jobList";

const a = { id: "a", saved_jobs: "0" };
const b = { id: "b", saved_jobs: "0" };

describe("jobList", () => {
  it("search term: trimmed, at least 2 characters", () => {
    expect([" dev ", "d", "   ", " d "].map(toSearchTerm)).toEqual(["dev", "", "", ""]);
  });

  it("keeps the first of two equal jobs", () => {
    expect(uniqueJobs([a, b, { ...a, saved_jobs: "1" }])).toEqual([a, b]);
  });

  it("sets the flag in every answer shape, and does not make old data fresh", () => {
    const qc = new QueryClient();
    const old = { updatedAt: 1000 };
    qc.setQueryData(["jobs", { search: "" }], { pages: [{ data: { result: [a, b], total_count: 2 } }] }, old);
    qc.setQueryData(["featured-jobs"], { pages: [{ result: [a] }] }, old);
    qc.setQueryData(["recommended-jobs-top", {}], { data: { result: [a] } }, old);
    qc.setQueryData(["job-details", "a"], { data: a }, old);
    qc.setQueryData(["similar-jobs", "b", 1], { jobs: [a] }, old);
    qc.setQueryData(["company-jobs", "c1", 1], { jobs: [a, b] }, old);
    qc.setQueryData(["companies-list"], { result: [a] }, old);
    setCachedJobSaved(qc, { jobId: "a", saved: true });
    const saved = { id: "a", saved_jobs: "1" };
    expect(qc.getQueryData(["jobs", { search: "" }])).toEqual({ pages: [{ data: { result: [saved, b], total_count: 2 } }] });
    expect(qc.getQueryData(["featured-jobs"])).toEqual({ pages: [{ result: [saved] }] });
    expect(qc.getQueryData(["recommended-jobs-top", {}])).toEqual({ data: { result: [saved] } });
    expect(qc.getQueryData(["job-details", "a"])).toEqual({ data: saved });
    expect(qc.getQueryData(["similar-jobs", "b", 1])).toEqual({ jobs: [saved] });
    expect(qc.getQueryData(["company-jobs", "c1", 1])).toEqual({ jobs: [saved, b] });
    expect(qc.getQueryData(["companies-list"])).toEqual({ result: [a] });
    expect(qc.getQueryState(["featured-jobs"])!.dataUpdatedAt).toBe(1000);
  });

  it("a confirmed unsave leaves the Saved tab once, also when repeated", () => {
    const qc = new QueryClient();
    qc.setQueryData(["saved-jobs"], { pages: [{ result: [a], total_count: 12 }, { result: [b], total_count: 12 }] });
    applyConfirmedSave(qc, { jobId: "b", saved: false });
    applyConfirmedSave(qc, { jobId: "b", saved: false });
    expect(qc.getQueryData(["saved-jobs"])).toEqual({
      pages: [{ result: [a], total_count: 11 }, { result: [], total_count: 11 }],
    });
  });
});
