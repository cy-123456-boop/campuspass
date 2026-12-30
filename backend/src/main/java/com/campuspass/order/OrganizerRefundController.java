package com.campuspass.order;

import com.campuspass.order.dto.RefundView;
import com.campuspass.security.AuthPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/organizer/refunds")
public class OrganizerRefundController {

    private final RefundService refundService;

    public OrganizerRefundController(RefundService refundService) {
        this.refundService = refundService;
    }

    @GetMapping
    public List<RefundView> list(@AuthenticationPrincipal AuthPrincipal principal,
                                 @RequestParam(required = false) String status) {
        return refundService.listForOrganizer(principal, status);
    }

    @PostMapping("/{id}/approve")
    public RefundView approve(@PathVariable Long id,
                              @AuthenticationPrincipal AuthPrincipal principal) {
        return refundService.approve(principal, id, false);
    }

    @PostMapping("/{id}/reject")
    public RefundView reject(@PathVariable Long id,
                             @AuthenticationPrincipal AuthPrincipal principal) {
        return refundService.reject(principal, id, false);
    }
}
