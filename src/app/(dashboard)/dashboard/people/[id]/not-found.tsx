import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="p-5 sm:p-8">
      <h1 className="text-xl font-bold text-navy-deep">That person is not on the staff list</h1>
      <Link href="/dashboard/people" className="mt-3 inline-block text-sm font-semibold text-steel underline">Back to Employees</Link>
    </div>
  );
}
