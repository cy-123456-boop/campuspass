package com.campuspass.order;

import com.campuspass.order.dto.StudentActivityView;
import com.campuspass.security.AuthPrincipal;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/student/activities")
public class StudentActivityController {

    private final StudentCenterService studentCenterService;

    public StudentActivityController(StudentCenterService studentCenterService) {
        this.studentCenterService = studentCenterService;
    }

    @GetMapping
    public List<StudentActivityView> myActivities(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) String group,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return studentCenterService.listMyActivities(principal, group, from, to);
    }
}
