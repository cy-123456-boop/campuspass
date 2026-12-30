package com.campuspass.order;

import com.campuspass.common.PageResult;
import com.campuspass.order.dto.CreateOrderRequest;
import com.campuspass.order.dto.OrderView;
import com.campuspass.order.dto.PayView;
import com.campuspass.order.dto.RefundView;
import com.campuspass.order.dto.StudentOrderView;
import com.campuspass.security.AuthPrincipal;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/student/orders")
public class StudentOrderController {

    private final OrderService orderService;
    private final RefundService refundService;
    private final StudentCenterService studentCenterService;

    public StudentOrderController(OrderService orderService,
                                  RefundService refundService,
                                  StudentCenterService studentCenterService) {
        this.orderService = orderService;
        this.refundService = refundService;
        this.studentCenterService = studentCenterService;
    }

    @GetMapping
    public PageResult<StudentOrderView> myOrders(
            @AuthenticationPrincipal AuthPrincipal principal,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "10") long size) {
        return studentCenterService.listMyOrders(principal, status, from, to, page, size);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderView create(@AuthenticationPrincipal AuthPrincipal principal,
                            @Valid @RequestBody CreateOrderRequest request,
                            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        return orderService.create(principal, request, idempotencyKey);
    }

    @PostMapping("/{id}/pay")
    public PayView pay(@PathVariable Long id,
                       @AuthenticationPrincipal AuthPrincipal principal,
                       @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey) {
        return orderService.pay(principal, id, idempotencyKey);
    }

    @PostMapping("/{id}/cancel")
    public OrderView cancel(@PathVariable Long id,
                            @AuthenticationPrincipal AuthPrincipal principal) {
        return orderService.cancel(principal, id);
    }

    @PostMapping("/{id}/refund")
    @ResponseStatus(HttpStatus.CREATED)
    public RefundView applyRefund(@PathVariable Long id,
                                  @AuthenticationPrincipal AuthPrincipal principal) {
        return refundService.apply(principal, id);
    }
}
