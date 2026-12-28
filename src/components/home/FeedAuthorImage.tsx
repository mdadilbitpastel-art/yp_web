/* eslint-disable @typescript-eslint/no-explicit-any */
import Image from "next/image";
import Avatar from "../commonUI/Avatar";
import CompanyDefaultImg from "../../../public/images/company-logo-default.svg";

/** Logo or photo of a post's author; a person without a photo gets initials. */
export default function FeedAuthorImage({ author }: { author: any }) {
  const picture =
    author?.color_url || author?.logo_url || author?.profile_image_url;

  if (!picture && author?.type !== "company") {
    const [firstName, ...rest] = String(author?.name ?? "").split(" ");
    return <Avatar firstName={firstName} lastName={rest.join(" ")} size={50} />;
  }
  return (
    <Image
      src={picture || CompanyDefaultImg}
      width={50}
      height={50}
      alt="profile"
    />
  );
}
