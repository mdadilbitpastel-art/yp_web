"use client";

import React from "react";
import styles from "@/moduleCss/feeds.module.css";
import FeedLeftComponent from "./FeedLeftComponent";
import FeedPostComponent from "./FeedPostComponent";
import HomeBannerSlider from "./HomeBannerSlider";

const FeedLayout = () => {
  // The sidebar now shows for everyone. Logged-out visitors still get the
  // ProfileCardsmall (which hides itself when anonymous) and the Recommended
  // Jobs section, which shows a login prompt instead of personalised jobs.
  return (
    // `home-feed-layout` is a marker for globals.css: hides the page scrollbar
    // on desktop Home so its width matches the other header pages.
    <div className="home-feed-layout container mx-auto mt-6 px-4">
      <div className={`${styles.feed_row} max-content-height`}>
        <div className="col-lg-12 full-width-midium">
          <HomeBannerSlider />
        </div>
        <div className="col-lg-4 full-width-midium">
          <FeedLeftComponent />
        </div>
        <div className="col-lg-8 full-width-midium">
          <FeedPostComponent />
        </div>
      </div>
    </div>
  );
};

export default FeedLayout;
