package com.campuspass.activity;

import com.campuspass.activity.dto.ActivityCardView;
import com.campuspass.activity.dto.PublicActivityView;
import com.campuspass.common.PageResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/activities")
public class PublicActivityController {

    private final ActivityService activityService;

    public PublicActivityController(ActivityService activityService) {
        this.activityService = activityService;
    }

    @GetMapping
    public PageResult<ActivityCardView> list(
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size,
            @RequestParam(required = false) String keyword) {
        return activityService.listPublic(keyword, page, size);
    }

    @GetMapping("/{id}")
    public PublicActivityView detail(@PathVariable Long id) {
        return activityService.detailPublic(id);
    }
}
